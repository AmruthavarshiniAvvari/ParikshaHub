
import amqp from "amqplib";
import dotenv from "dotenv";
import {
  PrismaClient
} from "../../../services/api/src/generated/prisma/client";
import {
  S3Client,
  PutObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand
} from "@aws-sdk/client-s3";
import PDFDocument from "pdfkit";

dotenv.config({ path: "../../services/api/.env" });
dotenv.config();

const prisma = new PrismaClient();

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ||
  "amqp://pariksha:pariksha_dev@localhost:5672";

const EXCHANGE = "parikshahub.events";
const QUEUE = "admit-card.generate.queue";
const ROUTING_KEY = "admit-card.generate";

const BUCKET = process.env.S3_BUCKET || "parikshahub-admit-cards";

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || "http://localhost:9000",
  region: process.env.S3_REGION || "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || "pariksha",
    secretAccessKey: process.env.S3_SECRET_KEY || "pariksha_dev_2026"
  }
});

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: BUCKET }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: BUCKET }));
  }
}

function createPdf(candidate: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks: Buffer[] = [];

    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(22).text("EXAM ADMIT CARD", { align: "center" });
    doc.moveDown(2);

    doc.fontSize(12);
    doc.text(`Candidate Name: ${candidate.name}`);
    doc.text(`Candidate ID: ${candidate.id}`);
    doc.text(`Email: ${candidate.email}`);
    doc.moveDown();

    doc.text(`Exam: ${candidate.exam?.title || "N/A"}`);
    doc.text(
      `Exam Date: ${
        candidate.exam?.examDate
          ? candidate.exam.examDate.toDateString()
          : "N/A"
      }`
    );

    doc.moveDown();
    doc.text(
      `Centre: ${candidate.allocation?.centre?.name || "N/A"}`
    );
    doc.text(
      `City: ${candidate.allocation?.centre?.city || "N/A"}`
    );
    doc.text(
      `Centre Code: ${candidate.allocation?.centre?.code || "N/A"}`
    );

    doc.moveDown(2);
    doc.text("Please carry this admit card and a valid photo ID.");
    doc.end();
  });
}

async function processAdmitCardEvent(event: any) {
  const { eventId, candidateId, paymentId } = event;

  if (!eventId || !candidateId || !paymentId) {
    throw new Error("Invalid admit-card event");
  }

  const existing = await prisma.processedEvent.findUnique({
    where: { eventId }
  });

  if (existing) return;

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId }
  });

  if (
    !payment ||
    payment.status !== "SUCCESS" ||
    payment.candidateId !== candidateId
  ) {
    throw new Error("Valid successful payment not found");
  }

  const candidate = await prisma.candidate.findUnique({
    where: { id: candidateId },
    include: {
      exam: true,
      allocation: { include: { centre: true } },
      admitCard: true
    }
  });

  if (!candidate || !candidate.allocation) {
    throw new Error("Candidate or exam-centre allocation not found");
  }

  if (candidate.admitCard?.fileKey && candidate.admitCard.generatedAt) {
    await prisma.processedEvent.create({
      data: { eventId, eventType: "admit-card.generate" }
    });
    return;
  }

  await ensureBucket();

  const pdf = await createPdf(candidate);
  const fileKey = `admit-cards/${candidateId}.pdf`;

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: fileKey,
      Body: pdf,
      ContentType: "application/pdf"
    })
  );
    if (process.env.ADMIT_CARD_CRASH_AFTER_UPLOAD === "true") {
    console.error("TEST FAULT: Simulating worker crash after PDF upload.");
    process.exit(1);
  }

  await prisma.$transaction(async tx => {
    await tx.admitCard.upsert({
      where: { candidateId },
      update: {
        fileKey,
        generatedAt: new Date()
      },
      create: {
        candidateId,
        fileKey,
        generatedAt: new Date()
      }
    });

    await tx.candidate.update({
      where: { id: candidateId },
      data: { status: "ADMIT_CARD_GENERATED" }
    });

    await tx.processedEvent.create({
      data: {
        eventId,
        eventType: "admit-card.generate"
      }
    });
  });

  console.log(`Admit card generated for ${candidate.name}`);
}

async function runWorkerSession(): Promise<void> {
  const separator = RABBITMQ_URL.includes("?") ? "&" : "?";

  const connection = await amqp.connect(
    `${RABBITMQ_URL}${separator}heartbeat=30`
  );

  let closeSession!: () => void;

  const sessionClosed = new Promise<void>(resolve => {
    closeSession = resolve;
  });

  connection.on("error", error => {
    console.error("RabbitMQ connection error:", error.message);
  });

  connection.once("close", () => {
    console.warn("RabbitMQ connection closed.");
    closeSession();
  });

  try {
    const channel = await connection.createChannel();

    channel.on("error", error => {
      console.error("RabbitMQ channel error:", error.message);
    });

    channel.once("close", () => {
      console.warn("RabbitMQ channel closed.");
      closeSession();
    });

    await channel.assertExchange(EXCHANGE, "topic", {
      durable: true
    });

    await channel.assertQueue(QUEUE, {
      durable: true
    });

    await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY);

    await channel.prefetch(1);

    console.log("Admit-card worker connected and waiting for events...");

    await channel.consume(QUEUE, async message => {
      if (!message) return;

      try {
        const event = JSON.parse(message.content.toString());

        await processAdmitCardEvent(event);

        try {
          channel.ack(message);
        } catch (error) {
          console.error("Could not acknowledge message:", error);
        }
      } catch (error) {
        console.error("Admit-card worker processing error:", error);

        try {
          channel.nack(message, false, true);
        } catch (ackError) {
          console.error("Could not requeue message:", ackError);
        }
      }
    });

    await sessionClosed;

  } finally {
    try {
      await connection.close();
    } catch {
      // Connection may already be closed.
    }
  }
}

async function startWorker() {
  while (true) {
    try {
      await runWorkerSession();
    } catch (error) {
      console.error("Admit-card worker session failed:", error);
    }

    console.log("Reconnecting to RabbitMQ in 5 seconds...");
    await delay(5000);
  }
}

startWorker().catch(async error => {
  console.error("Fatal admit-card worker error:", error);
  await prisma.$disconnect();
  process.exit(1);
});
