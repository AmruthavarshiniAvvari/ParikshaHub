import "dotenv/config";
import { randomUUID } from "node:crypto";
import prisma from "../src/config/database";

const API = "http://localhost:4000";
const runId = randomUUID();

async function main() {
  const exam = await prisma.exam.create({
    data: {
      title: `Cache Test Exam ${runId}`,
      examDate: new Date("2027-01-15T09:00:00Z"),
    },
  });

  await prisma.examCentre.create({
    data: {
      code: `CACHE-${runId}`,
      name: "Cache Test Centre",
      city: "Bangalore",
      totalCapacity: 2,
      accessibleCapacity: 0,
      examId: exam.id,
    },
  });

  const candidate = await prisma.candidate.create({
    data: {
      name: "Cache Test Candidate",
      email: `cache-${runId}@example.com`,
      preferredCity: "Bangalore",
      examId: exam.id,
    },
  });

  console.log("Exam:", exam.id);
  console.log("Candidate:", candidate.id);

  const url = `${API}/api/exams/${exam.id}/capacity`;

  const before = await fetch(url).then(r => r.json()) as any;
  console.log("\nBefore allocation:");
  console.log("Allocated:", before.totalAllocated);
  console.log("Source:", before.source);

  const allocationResponse = await fetch(`${API}/api/allocations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      candidateId: candidate.id,
      examId: exam.id,
    }),
  });

  if (!allocationResponse.ok) {
    throw new Error(await allocationResponse.text());
  }

  console.log("\n[PASS] Candidate allocated");

  const redisKey = `exam-capacity:${exam.id}`;

  const { createClient } = await import("redis");
  const redis = createClient({
    url: process.env.REDIS_URL || "redis://localhost:6379",
  });
  await redis.connect();

  const keyAfterAllocation = await redis.exists(redisKey);
  console.log("Redis key exists immediately after allocation:", keyAfterAllocation);

  const after = await fetch(url).then(r => r.json()) as any;
  console.log("\nAfter allocation:");
  console.log("Allocated:", after.totalAllocated);
  console.log("Source:", after.source);

  const next = await fetch(url).then(r => r.json()) as any;
  console.log("\nSecond fetch:");
  console.log("Allocated:", next.totalAllocated);
  console.log("Source:", next.source);

  if (
    before.totalAllocated === 0 &&
    keyAfterAllocation === 0 &&
    after.totalAllocated === 1 &&
    after.source === "postgresql" &&
    next.source === "redis"
  ) {
    console.log("\n[PASS] REDIS CACHE INVALIDATION VERIFIED");
  } else {
    throw new Error("Cache invalidation verification failed");
  }

  await redis.quit();
}

main()
  .catch(error => {
    console.error("\n[FAIL]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
