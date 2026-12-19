import "dotenv/config";
import prisma from "../src/config/database";

async function main() {
  const candidates = await prisma.candidate.findMany({
    where: {
      examId: "exam-demo-2027",
      allocation: null
    },
    select: {
      id: true,
      name: true,
      email: true
    },
    take: 10
  });

  console.table(candidates);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
