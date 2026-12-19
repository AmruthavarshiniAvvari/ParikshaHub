import "dotenv/config";
import prisma from "../src/config/database";

async function main() {
  const candidate = await prisma.candidate.findFirst({
    where: {
      email: { startsWith: "cache-test-" },
      examId: "exam-demo-2027"
    }
  });

  if (!candidate) throw new Error("Test candidate not found");

  await prisma.candidate.update({
    where: { id: candidate.id },
    data: { accessibilityRequired: true }
  });

  console.log("Updated candidate:", candidate.id);
  console.log("Accessibility required: true");
}

main().finally(() => prisma.$disconnect());
