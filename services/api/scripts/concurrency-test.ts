import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/database";
import { allocateCandidate } from "../src/services/allocationService";

const runId = randomUUID();

async function main() {
  console.log("\n======================================");
  console.log(" PARIKSHAHUB CONCURRENCY TEST");
  console.log("======================================\n");

  const exam = await prisma.exam.create({
    data: {
      title: `Concurrency Test ${runId}`,
      examDate: new Date("2027-01-15T09:00:00Z"),
    },
  });

  const centre = await prisma.examCentre.create({
    data: {
      code: `CON-${runId}`,
      name: "Concurrency Test Centre",
      city: "Bangalore",
      totalCapacity: 7,
      accessibleCapacity: 2,
      examId: exam.id,
    },
  });

  const candidates = await Promise.all(
    Array.from({ length: 15 }, (_, index) =>
      prisma.candidate.create({
        data: {
          name: `Concurrency Candidate ${index + 1}`,
          email: `con-${runId}-${index + 1}@example.com`,
          examId: exam.id,
          preferredCity: "Bangalore",
          accessibilityRequired: index >= 10,
        },
      })
    )
  );

  console.log("[PASS] Exam and centre created");
  console.log("[PASS] 10 general and 5 accessible candidates created");
  console.log("\nLaunching 15 simultaneous allocation requests...\n");

  const results = await Promise.allSettled(
    candidates.map(candidate =>
      allocateCandidate(candidate.id, exam.id)
    )
  );

  const successful = results.filter(
    result => result.status === "fulfilled"
  );

  const failed = results.filter(
    result => result.status === "rejected"
  );

  const allocations = await prisma.allocation.findMany({
    where: { centreId: centre.id },
  });

  const generalAllocated = allocations.filter(
    allocation => !allocation.accessibleSeat
  ).length;

  const accessibleAllocated = allocations.filter(
    allocation => allocation.accessibleSeat
  ).length;

  const uniqueCandidates = new Set(
    allocations.map(allocation => allocation.candidateId)
  ).size;

  console.log("Allocation requests:", results.length);
  console.log("Successful:", successful.length);
  console.log("Rejected:", failed.length);

failed.forEach((result, index) => {
  if (result.status === "rejected") {
    console.log(`Rejected request ${index + 1}:`, result.reason);
  }
});
  console.log("General seats allocated:", generalAllocated, "/ 5");
  console.log("Accessible seats allocated:", accessibleAllocated, "/ 2");
  console.log("Total allocated:", allocations.length, "/ 7");
  console.log("Unique allocated candidates:", uniqueCandidates);

  const invariantPassed =
    generalAllocated <= 5 &&
    accessibleAllocated <= 2 &&
    allocations.length <= 7 &&
    uniqueCandidates === allocations.length &&
    allocations.every(allocation =>
      allocation.accessibleSeat
        ? candidates.find(c => c.id === allocation.candidateId)?.accessibilityRequired
        : !candidates.find(c => c.id === allocation.candidateId)?.accessibilityRequired
    );

  if (!invariantPassed) {
    throw new Error("CAPACITY OR ACCESSIBILITY INVARIANT FAILED");
  }

  console.log("\n[PASS] Capacity and accessibility invariants preserved");

  const allocatedCandidateId = allocations[0]?.candidateId;

  if (allocatedCandidateId) {
    const repeated = await Promise.all(
      Array.from({ length: 5 }, () =>
        allocateCandidate(allocatedCandidateId, exam.id)
      )
    );

    const sameAllocation = repeated.every(
      allocation => allocation.id === allocations[0].id
    );

    if (!sameAllocation) {
      throw new Error("Idempotency test failed");
    }

    console.log("[PASS] Five repeated requests returned the same allocation");
  }

  if (allocations.length === 7) {
    console.log("[PASS] All available seats were allocated");
  } else {
    console.log(
      "[INFO] Some requests did not allocate a seat. Inspect rejection reasons and retry behaviour."
    );
  }

  console.log("\n======================================");
  console.log(" CONCURRENCY TEST COMPLETED");
  console.log("======================================");
  console.log("Exam:", exam.id);
  console.log("Centre:", centre.id);
  console.log("Test records retained in PostgreSQL.");
}

main()
  .catch(error => {
    console.error("\n[FAIL]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

