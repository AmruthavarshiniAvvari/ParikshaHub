import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";

import app from "../src/app";
import prisma from "../src/config/database";

const testId = randomUUID();

const paymentProviderEventId = `TEST-PAY-${testId}`;

let baseUrl = "";
let server: ReturnType<typeof app.listen>;

let paymentCandidateId = "";
let allocationCandidateId = "";
let capacityCandidateId = "";
let examId = "";
let centreId = "";

before(async () => {
  // Start Express on an available port.
  server = app.listen(0);

  await once(server, "listening");

  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;

  // Create isolated test data.
  const exam = await prisma.exam.create({
    data: {
      title: `Integration Test Exam ${testId}`,
      examDate: new Date("2027-01-15T09:00:00.000Z"),
    },
  });

  examId = exam.id;

  const centre = await prisma.examCentre.create({
    data: {
      code: `TEST-${testId}`,
      name: "Integration Test Centre",
      city: "Bangalore",
      totalCapacity: 1,
      accessibleCapacity: 0,
      examId,
    },
  });

  centreId = centre.id;

  const paymentCandidate = await prisma.candidate.create({
    data: {
      name: "Payment Test Candidate",
      email: `payment-${testId}@example.com`,
    },
  });

  paymentCandidateId = paymentCandidate.id;

  const allocationCandidate = await prisma.candidate.create({
    data: {
      name: "Allocation Test Candidate",
      email: `allocation-${testId}@example.com`,
      examId,
      preferredCity: "Bangalore",
    },
  });

  allocationCandidateId = allocationCandidate.id;

  const capacityCandidate = await prisma.candidate.create({
    data: {
      name: "Capacity Test Candidate",
      email: `capacity-${testId}@example.com`,
      examId,
      preferredCity: "Bangalore",
    },
  });

  capacityCandidateId = capacityCandidate.id;
});

after(async () => {
  // Remove only records created by this test suite.
  const candidateIds = [
    paymentCandidateId,
    allocationCandidateId,
    capacityCandidateId,
  ].filter(Boolean);

  if (candidateIds.length > 0) {
    const relatedEvents = await prisma.outboxEvent.findMany({
      where: {
        eventType: "payment.success",
        createdAt: {
          gte: testStartedAt,
        },
      },
    });

    const testEventIds = relatedEvents
      .filter((event) => {
        const payload = event.payload as Record<string, unknown>;
        return candidateIds.includes(String(payload.candidateId));
      })
      .map((event) => event.id);

    await prisma.outboxEvent.deleteMany({
      where: {
        id: { in: testEventIds },
      },
    });

    await prisma.admitCard.deleteMany({
      where: { candidateId: { in: candidateIds } },
    });
await prisma.allocation.deleteMany({
      where: { candidateId: { in: candidateIds } },
    });

    await prisma.payment.deleteMany({
      where: { candidateId: { in: candidateIds } },
    });

    await prisma.candidate.deleteMany({
      where: { id: { in: candidateIds } },
    });
  }

  if (centreId) {
    await prisma.examCentre.deleteMany({
      where: { id: centreId },
    });
  }

  if (examId) {
    await prisma.exam.deleteMany({
      where: { id: examId },
    });
  }

  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});

const testStartedAt = new Date();

async function postJson(path: string, body: object) {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("ParikshaHub API integration tests", async (t) => {
  await t.test("Health endpoint returns healthy", async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.json() as {
      status: string;
      database: string;
    };

    assert.equal(response.status, 200);
    assert.equal(body.status, "healthy");
    assert.equal(body.database, "connected");
  });

  await t.test("Payment callback rejects missing fields", async () => {
    const response = await postJson("/api/payments/callback", {
      candidateId: paymentCandidateId,
    });

    assert.equal(response.status, 400);
  });

  await t.test("Payment callback rejects invalid status", async () => {
    const response = await postJson("/api/payments/callback", {
      candidateId: paymentCandidateId,
      amount: 500,
      providerEventId: paymentProviderEventId,
      status: "UNKNOWN",
    });

    assert.equal(response.status, 400);
  });

  await t.test("Successful payment is saved in PostgreSQL", async () => {
    const response = await postJson("/api/payments/callback", {
      candidateId: paymentCandidateId,
      amount: 500,
      providerEventId: paymentProviderEventId,
      status: "SUCCESS",
    });

    const body = await response.json() as {
      message: string;
      duplicate: boolean;
      paymentId: string;
    };

    assert.equal(response.status, 201);
    assert.equal(body.duplicate, false);
    assert.ok(body.paymentId);

    const payment = await prisma.payment.findUnique({
      where: { providerEventId: paymentProviderEventId },
    });

    assert.ok(payment);
    assert.equal(payment.status, "SUCCESS");
    assert.equal(payment.candidateId, paymentCandidateId);

    const outboxEvent = await prisma.outboxEvent.findFirst({
      where: {
        eventType: "payment.success",
        createdAt: { gte: testStartedAt },
      },
    });

    assert.ok(outboxEvent);
  });

  await t.test("Duplicate payment callback does not create another payment", async () => {
    const response = await postJson("/api/payments/callback", {
      candidateId: paymentCandidateId,
      amount: 500,
      providerEventId: paymentProviderEventId,
      status: "SUCCESS",
    });

    const body = await response.json() as {
      duplicate: boolean;
    };

    assert.equal(response.status, 200);
    assert.equal(body.duplicate, true);

    const paymentCount = await prisma.payment.count({
      where: { providerEventId: paymentProviderEventId },
    });

    assert.equal(paymentCount, 1);
  });

  await t.test("Candidate allocation succeeds", async () => {
    const response = await postJson("/api/allocations", {
      candidateId: allocationCandidateId,
      examId,
    });

    const body = await response.json() as {
      message: string;
      allocation: { id: string; centreId: string };
    };

    assert.equal(response.status, 200);
    assert.ok(body.allocation.id);
    assert.equal(body.allocation.centreId, centreId);
  });

  await t.test("Repeated allocation is idempotent", async () => {
    const response = await postJson("/api/allocations", {
      candidateId: allocationCandidateId,
      examId,
    });

    const body = await response.json() as {
      allocation: { id: string };
    };

    assert.equal(response.status, 200);

    const allocationCount = await prisma.allocation.count({
      where: { candidateId: allocationCandidateId },
    });

    assert.equal(allocationCount, 1);

    const savedAllocation = await prisma.allocation.findUnique({
      where: { candidateId: allocationCandidateId },
    });

    assert.equal(body.allocation.id, savedAllocation?.id);
  });

  await t.test("Allocation rejects candidates when centre capacity is full", async () => {
    const response = await postJson("/api/allocations", {
      candidateId: capacityCandidateId,
      examId,
    });

    const body = await response.json() as {
      message: string;
    };

    assert.equal(response.status, 409);
    assert.match(body.message, /capacity/i);

    const allocationCount = await prisma.allocation.count({
      where: { candidateId: capacityCandidateId },
    });

    assert.equal(allocationCount, 0);
  });
});

