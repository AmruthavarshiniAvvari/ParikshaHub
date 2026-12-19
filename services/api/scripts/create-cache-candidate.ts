import "dotenv/config";
import prisma from "../src/config/database";

async function main() {
  const candidate = await prisma.candidate.create({
    data: {
      name: "Dashboard Cache Test",
      email: `cache-test-${Date.now()}@example.com`,
      examId: "exam-demo-2027",
      preferredCity: "Hyderabad",
      accessibilityRequired: false
    }
  });

  console.log("Candidate created:");
  console.log("ID:", candidate.id);
  console.log("Name:", candidate.name);
  console.log("Email:", candidate.email);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
