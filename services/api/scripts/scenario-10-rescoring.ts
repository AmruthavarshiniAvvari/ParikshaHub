
import dotenv from "dotenv";
dotenv.config();

import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

import app from "../src/app";
import prisma from "../src/config/database";

async function main() {
  let examId: string | undefined;
  let server: ReturnType<typeof app.listen> | undefined;

  try {
    console.log("\n======================================");
    console.log(" SCENARIO 10: ANSWER KEY RESCORING");
    console.log("======================================\n");

    // Start the real Express application on an available port.
    server = app.listen(0);

    await new Promise<void>((resolve, reject) => {
      server!.once("listening", resolve);
      server!.once("error", reject);
    });

    const address = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${address.port}`;

    async function api(
      path: string,
      method: "GET" | "POST",
      body?: unknown
    ) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        ...(body === undefined
          ? {}
          : { body: JSON.stringify(body) }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          `${method} ${path} failed (${response.status}): ${JSON.stringify(data)}`
        );
      }

      return data;
    }

    // 1. Create an isolated test exam.
    const exam = await prisma.exam.create({
      data: {
        title: "Scenario 10 Rescoring Test",
        examDate: new Date("2027-01-15T09:00:00.000Z"),
      },
    });

    examId = exam.id;

    const candidate = await prisma.candidate.create({
      data: {
        name: "Rescoring Test Candidate",
        email: `rescoring-${Date.now()}@example.com`,
        examId,
      },
    });

    console.log("[PASS] Test exam and candidate created");

    // 2. Create four exam questions.
    const questionResponse = await api(
      `/api/scoring/exams/${examId}/questions`,
      "POST",
      {
        questions: [
          { questionNumber: 1, prompt: "Question 1" },
          { questionNumber: 2, prompt: "Question 2" },
          { questionNumber: 3, prompt: "Question 3" },
          { questionNumber: 4, prompt: "Question 4" },
        ],
      }
    );

    const questions = questionResponse.questions;

    assert.equal(questions.length, 4);

    const [q1, q2, q3, q4] = questions;

    console.log("[PASS] Four exam questions created");

    // 3. Create and publish answer-key version 1.
    const version1Response = await api(
      `/api/scoring/exams/${examId}/answer-keys`,
      "POST",
      {
        items: [
          { questionId: q1.id, correctAnswer: "A", marks: 1 },
          { questionId: q2.id, correctAnswer: "B", marks: 1 },
          { questionId: q3.id, correctAnswer: "C", marks: 1 },
          { questionId: q4.id, correctAnswer: "D", marks: 1 },
        ],
      }
    );

    const version1Id = version1Response.answerKey.id;

    assert.equal(version1Response.answerKey.version, 1);

    await api(
      `/api/scoring/answer-keys/${version1Id}/publish`,
      "POST"
    );

    console.log("[PASS] Answer-key version 1 published");

    // 4. Submit candidate answers.
    // Version 1 expected score: 2/4.
    const submissionResponse = await api(
      `/api/scoring/exams/${examId}/submissions`,
      "POST",
      {
        candidateId: candidate.id,
        answers: [
          { questionId: q1.id, answer: "A" },
          { questionId: q2.id, answer: "C" },
          { questionId: q3.id, answer: "X" },
          { questionId: q4.id, answer: "D" },
        ],
      }
    );

    const submissionId = submissionResponse.submission.id;

    console.log("[PASS] Candidate answers submitted");

    // 5. Evaluate using version 1.
    await api(
      `/api/scoring/exams/${examId}/answer-keys/${version1Id}/rescore`,
      "POST"
    );

    const firstResults = await api(
      `/api/scoring/submissions/${submissionId}/results`,
      "GET"
    );

    const originalResult = firstResults.results.find(
      (result: any) => result.answerKeyVersion.version === 1
    );

    assert.ok(originalResult, "Version 1 result should exist");
    assert.equal(Number(originalResult.totalMarks), 2);
    assert.equal(Number(originalResult.maxMarks), 4);
    assert.equal(originalResult.correctCount, 2);

    const originalResultId = originalResult.id;

    console.log("[PASS] Version 1 score: 2/4");

    // 6. Create version 2.
    // Q1: A -> B
    // Q2: B -> C
    // Q3: C -> D
    // Q4: removed.
    const version2Response = await api(
      `/api/scoring/exams/${examId}/answer-keys`,
      "POST",
      {
        items: [
          { questionId: q1.id, correctAnswer: "B", marks: 1 },
          { questionId: q2.id, correctAnswer: "C", marks: 1 },
          { questionId: q3.id, correctAnswer: "D", marks: 1 },
        ],
      }
    );

    const version2Id = version2Response.answerKey.id;

    assert.equal(version2Response.answerKey.version, 2);
    assert.equal(version2Response.answerKey.items.length, 3);

    await api(
      `/api/scoring/answer-keys/${version2Id}/publish`,
      "POST"
    );

    console.log(
      "[PASS] Version 2 published with three corrected answers and Q4 removed"
    );

    // 7. Rescore using version 2.
    // Expected score: 1/3.
    await api(
      `/api/scoring/exams/${examId}/answer-keys/${version2Id}/rescore`,
      "POST"
    );

    const secondResults = await api(
      `/api/scoring/submissions/${submissionId}/results`,
      "GET"
    );

    const updatedResult = secondResults.results.find(
      (result: any) => result.answerKeyVersion.version === 2
    );

    assert.ok(updatedResult, "Version 2 result should exist");
    assert.equal(Number(updatedResult.totalMarks), 1);
    assert.equal(Number(updatedResult.maxMarks), 3);
    assert.equal(updatedResult.correctCount, 1);

    console.log("[PASS] Version 2 score: 1/3");

    // 8. Verify version 1 result remains unchanged.
    const preservedOriginal = secondResults.results.find(
      (result: any) => result.answerKeyVersion.version === 1
    );

    assert.ok(preservedOriginal);
    assert.equal(preservedOriginal.id, originalResultId);
    assert.equal(Number(preservedOriginal.totalMarks), 2);
    assert.equal(Number(preservedOriginal.maxMarks), 4);

    console.log("[PASS] Original version 1 result remains unchanged");

    // 9. Repeat rescoring to verify idempotency.
    await api(
      `/api/scoring/exams/${examId}/answer-keys/${version2Id}/rescore`,
      "POST"
    );

    const repeatedResults = await api(
      `/api/scoring/submissions/${submissionId}/results`,
      "GET"
    );

    assert.equal(
      repeatedResults.results.length,
      2,
      "Repeated rescoring must not create duplicate results"
    );

    const repeatedVersion2 = repeatedResults.results.find(
      (result: any) => result.answerKeyVersion.version === 2
    );

    assert.equal(repeatedVersion2.id, updatedResult.id);

    console.log("[PASS] Repeated rescoring is idempotent");

    console.log("\n======================================");
    console.log(" SCENARIO 10 PASSED");
    console.log("======================================");
    console.log("Version 1: 2/4");
    console.log("Version 2: 1/3");
    console.log("Original result preserved: YES");
    console.log("Duplicate results created: NO");
    console.log("======================================\n");
  } finally {
    try {
      // Clean up the isolated test exam and all dependent records.
      const testExams = await prisma.exam.findMany({
        where: {
          title: "Scenario 10 Rescoring Test",
        },
        select: { id: true },
      });

      const testExamIds = testExams.map((exam) => exam.id);

      if (testExamIds.length > 0) {
        const testQuestions = await prisma.examQuestion.findMany({
          where: {
            examId: { in: testExamIds },
          },
          select: { id: true },
        });

        const questionIds = testQuestions.map(
          (question) => question.id
        );

        // Delete answer-key items before their referenced questions.
        await prisma.answerKeyItem.deleteMany({
          where: {
            questionId: { in: questionIds },
          },
        });

        // Delete candidates and their submissions/results.
        await prisma.candidate.deleteMany({
          where: {
            examId: { in: testExamIds },
          },
        });

        // Delete exams and remaining dependent records.
        await prisma.exam.deleteMany({
          where: {
            id: { in: testExamIds },
          },
        });

        console.log("[CLEANUP] Test records removed");
      }
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      }

      await prisma.$disconnect();
    }
  }
}

main().catch((error) => {
  console.error("\n[SCENARIO 10 FAILED]", error);
  process.exitCode = 1;
});
