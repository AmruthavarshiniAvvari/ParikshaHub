import "dotenv/config";
import { performance } from "node:perf_hooks";
import prisma from "../src/config/database";

const BASE_URL = process.env.API_URL || "http://localhost:4000";
const TOTAL_REQUESTS = 300;
const CONCURRENCY = 20;

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(p * sorted.length) - 1] ?? 0;
}

async function main() {
  const exam = await prisma.exam.findFirst({
    where: { centres: { some: {} } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (!exam) {
    throw new Error("No examination with centres found in PostgreSQL.");
  }

  const endpoint = `${BASE_URL}/api/exams/${exam.id}/capacity`;

  console.log("\n======================================");
  console.log(" PARIKSHAHUB API LOAD TEST");
  console.log("======================================");
  console.log("Endpoint:", endpoint);
  console.log("Requests:", TOTAL_REQUESTS);
  console.log("Concurrency:", CONCURRENCY);

  // Warm up the endpoint and Redis cache.
  for (let i = 0; i < 10; i++) {
    const response = await fetch(endpoint);
    if (!response.ok) {
      throw new Error(`Warm-up failed with HTTP ${response.status}`);
    }
  }

  console.log("[PASS] Warm-up completed");

  const latencies: number[] = [];
  const statusCounts: Record<string, number> = {};
  let errors = 0;
  let completed = 0;

  const start = performance.now();

  async function worker() {
    while (true) {
      const requestNumber = completed++;

      if (requestNumber >= TOTAL_REQUESTS) return;

      const requestStart = performance.now();

      try {
        const response = await fetch(endpoint);
        const duration = performance.now() - requestStart;

        latencies.push(duration);
        const status = String(response.status);
        statusCounts[status] = (statusCounts[status] || 0) + 1;

        if (!response.ok) errors++;

        await response.arrayBuffer();
      } catch (error) {
        errors++;
        console.error("Request error:", error);
      }
    }
  }

  await Promise.all(
    Array.from({ length: CONCURRENCY }, () => worker())
  );

  const elapsedSeconds = (performance.now() - start) / 1000;
  const successful = latencies.length - errors;

  console.log("\n========== LOAD TEST RESULTS ==========");
  console.log("Total requests:", TOTAL_REQUESTS);
  console.log("Completed responses:", latencies.length);
  console.log("Errors:", errors);
  console.log("HTTP status counts:", statusCounts);
  console.log("Duration:", elapsedSeconds.toFixed(2), "seconds");
  console.log(
    "Throughput:",
    (TOTAL_REQUESTS / elapsedSeconds).toFixed(2),
    "requests/second"
  );

  if (latencies.length > 0) {
    console.log("Average latency:", (
      latencies.reduce((a, b) => a + b, 0) / latencies.length
    ).toFixed(2), "ms");

    console.log("Median latency (p50):", percentile(latencies, 0.50).toFixed(2), "ms");
    console.log("p95 latency:", percentile(latencies, 0.95).toFixed(2), "ms");
    console.log("p99 latency:", percentile(latencies, 0.99).toFixed(2), "ms");
    console.log("Maximum latency:", Math.max(...latencies).toFixed(2), "ms");
  }

  console.log("\n======================================");

  if (errors > 0 || successful !== TOTAL_REQUESTS) {
    throw new Error("Load test completed with failed requests.");
  }

  console.log("[PASS] All load-test requests succeeded");
}

main()
  .catch(error => {
    console.error("\n[FAIL]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
