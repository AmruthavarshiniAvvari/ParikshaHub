import amqp from "amqplib";
import dotenv from "dotenv";
import { PrismaClient } from "../../../services/api/src/generated/prisma/client";
import {
  S3Client,
  PutObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand
} from "@aws-sdk/client-s3";

dotenv.config({ path: "../../services/api/.env" });
dotenv.config();

const prisma = new PrismaClient();

const EXCHANGE = "parikshahub.events";
const QUEUE = "scan.batch.upload.queue";
const ROUTING_KEY = "scan.batch.upload";
const BUCKET = process.env.SCAN_BUCKET || "parikshahub-scans";

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || "http://localhost:9000",
  region: process.env.S3_REGION || "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || "pariksha",
    secretAccessKey: process.env.S3_SECRET_KEY || "pariksha_dev_2026"
  }
});

type ScanFileInput = {
  fileName: string;
  contentBase64: string;
  checksum?: string;
};

type ScanBatchEvent = {
  batchKey: string;
  files: ScanFileInput[];
};

async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
  }
}

async function processBatch(event: ScanBatchEvent) {
  if (!event.batchKey || !Array.isArray(event.files) || event.files.length === 0) {
    throw new Error("Invalid scan batch event");
  }

  const batch = await prisma.scanBatch.upsert({
    where: { batchKey: event.batchKey },
    update: {
      totalFiles: event.files.length,
      status: "UPLOADING"
    },
    create: {
      batchKey: event.batchKey,
      totalFiles: event.files.length,
      status: "UPLOADING"
    }
  });

  let uploadedThisAttempt = 0;

  for (const file of event.files) {
    if (!file.fileName || !file.contentBase64) {
      throw new Error("Scan file is missing its name or content");
    }

    const record = await prisma.scanFile.upsert({
      where: {
        batchId_fileName: {
          batchId: batch.id,
          fileName: file.fileName
        }
      },
      update: {},
      create: {
        batchId: batch.id,
        fileName: file.fileName,
        checksum: file.checksum
      }
    });

    if (record.status === "UPLOADED") {
      console.log(`Skipping already uploaded file: ${file.fileName}`);
      continue;
    }

    const fileKey =
      `scan-batches/${encodeURIComponent(event.batchKey)}/${encodeURIComponent(file.fileName)}`;

    const body = Buffer.from(file.contentBase64, "base64");

    await s3.send(new PutObjectCommand({
      Bucket: BUCKET,
      Key: fileKey,
      Body: body,
      ContentType: "application/octet-stream"
    }));

    await prisma.scanFile.update({
      where: { id: record.id },
      data: {
        status: "UPLOADED",
        fileKey,
        checksum: file.checksum,
        uploadedAt: new Date()
      }
    });

    uploadedThisAttempt++;
    console.log(`Uploaded scan file: ${file.fileName}`);

    const crashAfter = Number(process.env.SCAN_CRASH_AFTER_FILES || 0);

    if (crashAfter > 0 && uploadedThisAttempt >= crashAfter) {
      console.error("TEST FAULT: Simulating scan worker crash.");
      process.exit(1);
    }
  }

  await prisma.scanBatch.update({
    where: { id: batch.id },
    data: {
      status: "COMPLETED",
      completedFiles: event.files.length
    }
  });

  console.log(`Scan batch completed: ${event.batchKey}`);
}

async function main() {
  await ensureBucket();

  const connection = await amqp.connect(
    process.env.RABBITMQ_URL ||
    "amqp://pariksha:pariksha_dev@localhost:5672"
  );

  const channel = await connection.createChannel();

  await channel.assertExchange(EXCHANGE, "topic", { durable: true });
  await channel.assertQueue(QUEUE, { durable: true });
  await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY);
  await channel.prefetch(1);

  console.log("Scan worker connected and waiting for batches...");

  await channel.consume(QUEUE, async message => {
    if (!message) return;

    try {
      const event = JSON.parse(
        message.content.toString()
      ) as ScanBatchEvent;

      await processBatch(event);
      channel.ack(message);
    } catch (error) {
      console.error("Scan batch processing failed:", error);

      channel.nack(message, false, true);
    }
  });
}

main().catch(error => {
  console.error("Scan worker failed to start:", error);
  process.exit(1);
});
