import "dotenv/config";
import { randomUUID, randomInt } from "node:crypto";
import prisma from "../src/config/database";
import {
  allocateCandidate,
  AllocationError,
} from "../src/services/allocationService";

const runId = randomUUID();
const ROUNDS = 3;
const CANDIDATES_PER_EXAM = 24;

function shuffle<T>(items: T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

async function main() {
  console.log("\n======================================");
  console.log(" PARIKSHAHUB RANDOMIZED INVARIANT TEST");
  console.log("======================================\n");

  let totalAllocated = 0;
  let totalRejected = 0;

  for (let round = 1; round <= ROUNDS; round++) {
    console.log(`\n========== EXAMINATION ${round} ==========`);

    const exam = await prisma.exam.create({
      data: {
        title: `Randomized Test ${round} ${runId}`,
        examDate: new Date("2027-01-15T09:00:00Z"),
      },
    });

    const centreConfigs = [
      {
        city: "Bangalore",
        totalCapacity: randomInt(6, 9),
        accessibleCapacity: randomInt(2, 4),
      },
      {
        city: "Hyderabad",
        totalCapacity: randomInt(6, 9),
        accessibleCapacity: randomInt(2, 4),
      },
    ];

    const centres = await Promise.all(
      centreConfigs.map((config, index) =>
        prisma.examCentre.create({
          data: {
            code: `RND-${runId.slice(0, 8)}-${round}-${index}`,
            name: `Random Centre ${index + 1}`,
            city: config.city,
            totalCapacity: config.totalCapacity,
            accessibleCapacity: config.accessibleCapacity,
            examId: exam.id,
          },
        })
      )
    );

    const accessibilityFlags = shuffle([
      ...Array(10).fill(true),
      ...Array(14).fill(false),
    ]);

    const candidates = await Promise.all(
      accessibilityFlags.map((accessibilityRequired, index) =>
        prisma.candidate.create({
          data: {
            name: `Random Candidate ${round}-${index + 1}`,
            email: `rnd-${runId}-${round}-${index + 1}@example.com`,
            examId: exam.id,
            preferredCity:
              Math.random() < 0.5 ? "Bangalore" : "Hyderabad",
            accessibilityRequired,
          },
        })
      )
    );

    const totalCapacity = centres.reduce(
      (sum, centre) => sum + centre.totalCapacity,
      0
    );

    const generalCapacity = centres.reduce(
      (sum, centre) =>
        sum + centre.totalCapacity - centre.accessibleCapacity,
      0
    );

    const accessibleCapacity = centres.reduce(
      (sum, centre) => sum + centre.accessibleCapacity,
      0
    );

    console.log("Centres:", centres.length);
    console.log("Candidates:", candidates.length);
    console.log("Total capacity:", totalCapacity);
    console.log("General capacity:", generalCapacity);
    console.log("Accessible capacity:", accessibleCapacity);

    const results = await Promise.allSettled(
      candidates.map(candidate =>
        allocateCandidate(candidate.id, exam.id)
      )
    );

    const successful = results.filter(
      result => result.status === "fulfilled"
    );

    const rejected = results.filter(
      result => result.status === "rejected"
    );

    const unexpectedErrors = rejected.filter(result => {
      if (result.status !== "rejected") return false;

      return !(
        result.reason instanceof AllocationError &&
        result.reason.statusCode === 409
      );
    });

    const allocations = await prisma.allocation.findMany({
      where: {
        centreId: { in: centres.map(centre => centre.id) },
      },
    });

    const candidateMap = new Map(
      candidates.map(candidate => [candidate.id, candidate])
    );

    const uniqueCandidateIds = new Set(
      allocations.map(allocation => allocation.candidateId)
    );

    let invariantPassed =
      allocations.length <= totalCapacity &&
      uniqueCandidateIds.size === allocations.length &&
      unexpectedErrors.length === 0;

    for (const centre of centres) {
      const centreAllocations = allocations.filter(
        allocation => allocation.centreId === centre.id
      );

      const accessibleUsed = centreAllocations.filter(
        allocation => allocation.accessibleSeat
      ).length;

      const generalUsed = centreAllocations.filter(
        allocation => !allocation.accessibleSeat
      ).length;

      const generalLimit =
        centre.totalCapacity - centre.accessibleCapacity;

      if (
        accessibleUsed > centre.accessibleCapacity ||
        generalUsed > generalLimit ||
        centreAllocations.length > centre.totalCapacity
      ) {
        invariantPassed = false;
      }

      console.log(
        `${centre.city}: General ${generalUsed}/${generalLimit}, Accessible ${accessibleUsed}/${centre.accessibleCapacity}`
      );
    }

    for (const allocation of allocations) {
      const candidate = candidateMap.get(allocation.candidateId);

      if (
        !candidate ||
        candidate.examId !== exam.id ||
        candidate.accessibilityRequired !== allocation.accessibleSeat
      ) {
        invariantPassed = false;
      }
    }

    // Both candidate groups exceed their respective total capacities.
    // Therefore every available seat should be allocated.
    if (allocations.length !== totalCapacity) {
      invariantPassed = false;
    }

    if (successful.length !== totalCapacity) {
      invariantPassed = false;
    }

    if (rejected.length !== candidates.length - totalCapacity) {
      invariantPassed = false;
    }

    console.log("Successful:", successful.length);
    console.log("Rejected:", rejected.length);
    console.log("Actual allocations:", allocations.length);

    if (!invariantPassed) {
      console.error("Unexpected errors:", unexpectedErrors);
      throw new Error(`INVARIANT FAILURE IN EXAMINATION ${round}`);
    }

    console.log(`[PASS] Examination ${round} capacity invariants`);
    console.log(`[PASS] Examination ${round} accessibility rules`);
    console.log(`[PASS] Examination ${round} unique allocations`);
    console.log(`[PASS] Examination ${round} expected rejections`);

    const allocatedCandidate = allocations[0];

    if (allocatedCandidate) {
      const repeated = await Promise.all(
        Array.from({ length: 3 }, () =>
          allocateCandidate(allocatedCandidate.candidateId, exam.id)
        )
      );

      if (
        !repeated.every(
          allocation => allocation.id === allocatedCandidate.id
        )
      ) {
        throw new Error(`IDEMPOTENCY FAILURE IN EXAMINATION ${round}`);
      }

      console.log(`[PASS] Examination ${round} idempotency`);
    }

    totalAllocated += allocations.length;
    totalRejected += rejected.length;
  }

  console.log("\n======================================");
  console.log(" RANDOMIZED TEST SUMMARY");
  console.log("======================================");
  console.log("Examinations tested:", ROUNDS);
  console.log("Total allocated:", totalAllocated);
  console.log("Total expected rejections:", totalRejected);
  console.log("[PASS] ALL RANDOMIZED INVARIANTS VERIFIED");
}

main()
  .catch(error => {
    console.error("\n[FAIL]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
