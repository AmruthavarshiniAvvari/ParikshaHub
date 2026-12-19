import dotenv from "dotenv";
import prisma from "../src/config/database";

dotenv.config({ path: ".env" });

async function main() {
  const exam = await prisma.exam.upsert({
    where: { id: "exam-demo-2027" },
    update: {},
    create: {
      id: "exam-demo-2027",
      title: "ParikshaHub Demo Examination",
      examDate: new Date("2027-01-15T09:00:00Z"),
    },
  });

  const centres = [
    {
      id: "centre-bangalore",
      code: "BLR01",
      name: "Bangalore Examination Centre",
      city: "Bangalore",
      totalCapacity: 3,
      accessibleCapacity: 1,
    },
    {
      id: "centre-hyderabad",
      code: "HYD01",
      name: "Hyderabad Examination Centre",
      city: "Hyderabad",
      totalCapacity: 2,
      accessibleCapacity: 1,
    },
  ];

  for (const centre of centres) {
    await prisma.examCentre.upsert({
      where: {
        examId_code: {
          examId: exam.id,
          code: centre.code,
        },
      },
      update: {
        name: centre.name,
        city: centre.city,
        totalCapacity: centre.totalCapacity,
        accessibleCapacity: centre.accessibleCapacity,
      },
      create: {
        ...centre,
        examId: exam.id,
      },
    });
  }

  console.log("Allocation demo data created.");
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });