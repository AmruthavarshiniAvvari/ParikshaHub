
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";

import app from "../src/app";
import prisma from "../src/config/database";
import { expirePendingPayments } from "../src/services/paymentTimeoutService";

const testId = randomUUID();

const paymentProviderEventId = `TEST-PAY-${testId}`;

let baseUrl = "";
let server: ReturnType<typeof app.listen>;

let paymentCandidateId = "";
let allocationCandidateId = "";
let capacityCandidateId = "";
let examId = "";
let centreId = "";

const testStartedAt = new Date();

before(async () => {
  server = app.listen(0);

  await once(server, "listening");

  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;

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

    // PaymentCallback records are removed automatically
    // through the Payment relation's onDelete: Cascade.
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

  await t.test("Late SUCCESS recovers expired payment without duplicate events", async () => {
    // Create a new payment intent.
    const intentResponse = await postJson("/api/payments/intent", {
      candidateId: paymentCandidateId,
      amount: 750,
    });

    assert.equal(intentResponse.status, 201);

    const intent = await intentResponse.json() as {
      paymentId: string;
      status: string;
    };

    assert.equal(intent.status, "PENDING");

    // Simulate payment creation one hour ago.
    await prisma.payment.update({
      where: { id: intent.paymentId },
      data: {
        createdAt: new Date(Date.now() - 60 * 60 * 1000),
      },
    });

    // Expire only this candidate's pending payments.
    const expiredCount = await expirePendingPayments(paymentCandidateId);

    assert.equal(expiredCount, 1);

    let payment = await prisma.payment.findUnique({
      where: { id: intent.paymentId },
    });

    assert.equal(payment?.status, "FAILED");

    // Simulate SUCCESS arriving one hour late.
    const lateEventId = `LATE-SUCCESS-${testId}`;

    const lateResponse = await postJson("/api/payments/callback", {
      paymentId: intent.paymentId,
      providerEventId: lateEventId,
      status: "SUCCESS",
    });

    assert.equal(lateResponse.status, 200);

    payment = await prisma.payment.findUnique({
      where: { id: intent.paymentId },
    });

    assert.equal(payment?.status, "SUCCESS");

    // Repeat the same callback.
    const duplicateResponse = await postJson("/api/payments/callback", {
      paymentId: intent.paymentId,
      providerEventId: lateEventId,
      status: "SUCCESS",
    });

    const duplicateBody = await duplicateResponse.json() as {
      duplicate: boolean;
    };

    assert.equal(duplicateResponse.status, 200);
    assert.equal(duplicateBody.duplicate, true);

    // A different SUCCESS callback must not create another event.
    const secondResponse = await postJson("/api/payments/callback", {
      paymentId: intent.paymentId,
      providerEventId: `SECOND-SUCCESS-${testId}`,
      status: "SUCCESS",
    });

    assert.equal(secondResponse.status, 200);

    const successEventCount = await prisma.outboxEvent.count({
      where: {
        dedupeKey: `payment-success:${intent.paymentId}`,
      },
    });

    assert.equal(successEventCount, 1);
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
