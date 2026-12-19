import dotenv from "dotenv";
import { PrismaClient } from "../../../services/api/src/generated/prisma/client";

dotenv.config({ path: "../../services/api/.env" });
dotenv.config();

const prisma = new PrismaClient();

async function main() {
  const batch = await prisma.scanBatch.findUnique({
    where: { batchKey: "SCAN-RECOVERY-TEST-001" },
    include: { files: true }
  });

  if (!batch) {
    console.log("FAIL: Batch not found");
    return;
  }

  console.log({
    status: batch.status,
    totalFiles: batch.totalFiles,
    completedFiles: batch.completedFiles,
    databaseFileCount: batch.files.length,
    uploadedFileCount: batch.files.filter(
      file => file.status === "UPLOADED"
    ).length,
    fileNames: batch.files.map(file => file.fileName)
  });
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
