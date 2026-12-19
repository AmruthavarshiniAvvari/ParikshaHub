import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/database";

const API = process.env.API_BASE_URL || "http://localhost:4000";
const runId = randomUUID();
const startedAt = new Date();

async function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log("\n==================================");
  console.log(" PARIKSHAHUB END-TO-END SCENARIO");
  console.log("==================================\n");

  // 1. Check API availability.
  const health = await fetch(`${API}/health`);

  if (!health.ok) {
    throw new Error("API health check failed");
  }

  console.log("[PASS] API is healthy");

  // 2. Create a fresh exam and centre.
  const exam = await prisma.exam.create({
    data: {
      title: `E2E Assessment Exam ${runId}`,
      examDate: new Date("2027-01-15T09:00:00Z"),
    },
  });

  const centre = await prisma.examCentre.create({
    data: {
      code: `E2E-${runId}`,
      name: "E2E Test Examination Centre",
      city: "Bangalore",
      totalCapacity: 1,
      accessibleCapacity: 0,
      examId: exam.id,
    },
  });

  // 3. Register a fresh candidate.
  const candidate = await prisma.candidate.create({
    data: {
      name: "E2E Test Candidate",
      email: `e2e-${runId}@example.com`,
      preferredCity: "Bangalore",
      examId: exam.id,
    },
  });

  console.log("[PASS] Exam, centre and candidate created");
  console.log(`Candidate ID: ${candidate.id}`);

  // 4. Allocate before payment so the payment worker
  //    exercises the allocation-already-exists flow.
  const allocationResponse = await fetch(`${API}/api/allocations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      candidateId: candidate.id,
      examId: exam.id,
    }),
  });

  if (!allocationResponse.ok) {
    throw new Error(
      `Allocation failed: ${await allocationResponse.text()}`
    );
  }

  console.log("[PASS] Candidate allocated to examination centre");

  // 5. Submit successful payment.
  const providerEventId = `E2E-PAY-${runId}`;

  const paymentResponse = await fetch(`${API}/api/payments/callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      candidateId: candidate.id,
      amount: 500,
      providerEventId,
      status: "SUCCESS",
    }),
  });

  if (paymentResponse.status !== 201) {
    throw new Error(
      `Payment callback failed: ${await paymentResponse.text()}`
    );
  }

  console.log("[PASS] Successful payment recorded");

  // 6. Wait for both workers and the outbox dispatcher.
  console.log("\nWaiting for RabbitMQ workers and admit-card generation...");

  const timeoutAt = Date.now() + 90000;

  while (Date.now() < timeoutAt) {
    const [updatedCandidate, payment, outboxEvents] =
      await Promise.all([
        prisma.candidate.findUnique({
          where: { id: candidate.id },
          include: {
            admitCard: true,
            allocation: { include: { centre: true } },
          },
        }),
        prisma.payment.findUnique({
          where: { providerEventId },
        }),
        prisma.outboxEvent.findMany({
          where: {
            createdAt: { gte: startedAt },
            eventType: {
              in: ["payment.success", "admit-card.generate"],
            },
          },
        }),
      ]);

    const paymentEvent = outboxEvents.find(event => {
      const payload = event.payload as Record<string, unknown>;
      return (
        event.eventType === "payment.success" &&
        payload.candidateId === candidate.id
      );
    });

    const admitEvent = outboxEvents.find(
      event =>
        event.eventType === "admit-card.generate" &&
        event.dedupeKey === `admit-card:${candidate.id}`
    );

    const [paymentProcessed, admitProcessed] = await Promise.all([
      paymentEvent
        ? prisma.processedEvent.findUnique({
            where: { eventId: paymentEvent.id },
          })
        : null,
      admitEvent
        ? prisma.processedEvent.findUnique({
            where: { eventId: admitEvent.id },
          })
        : null,
    ]);

    if (
      payment?.status === "SUCCESS" &&
      paymentProcessed &&
      admitProcessed &&
      updatedCandidate?.status === "ADMIT_CARD_GENERATED" &&
      updatedCandidate.admitCard?.fileKey &&
      updatedCandidate.admitCard.generatedAt
    ) {
      console.log("[PASS] Payment worker processed payment event");
      console.log("[PASS] Admit-card worker processed generation event");
      console.log("[PASS] Admit-card record and file key verified");
      console.log("[PASS] Candidate status updated");

      console.log("\n==================================");
      console.log(" E2E SCENARIO: PASSED");
      console.log("==================================");
      console.log(`Candidate: ${candidate.id}`);
      console.log(`Exam: ${exam.id}`);
      console.log(`Centre: ${updatedCandidate.allocation?.centre.name}`);
      console.log(`Admit card: ${updatedCandidate.admitCard.fileKey}`);
      console.log(`Payment event: ${paymentEvent.id}`);
      console.log(`Admit event: ${admitEvent.id}`);
      console.log("\nScenario records retained in PostgreSQL.");

      return;
    }

    await delay(2000);
  }

  throw new Error(
    "Timed out waiting for payment processing and admit-card generation. Check API and worker logs."
  );
}

main()
  .catch(error => {
    console.error("\n[E2E FAILED]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
