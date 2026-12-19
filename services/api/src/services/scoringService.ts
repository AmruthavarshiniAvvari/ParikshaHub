import prisma from "../config/database";

export async function evaluateSubmission(
  submissionId: string,
  answerKeyVersionId: string
) {
  const submission = await prisma.examSubmission.findUnique({
    where: { id: submissionId },
    include: { answers: true },
  });

  if (!submission) throw new Error("Submission not found");

  const answerKey = await prisma.answerKeyVersion.findUnique({
    where: { id: answerKeyVersionId },
    include: { items: true },
  });

  if (!answerKey) throw new Error("Answer key version not found");

  if (answerKey.examId !== submission.examId) {
    throw new Error("Answer key and submission belong to different exams");
  }

  if (answerKey.status !== "PUBLISHED") {
    throw new Error("Only published answer keys can be evaluated");
  }

  // Never modify a result already calculated for this version.
  const existingResult = await prisma.evaluationResult.findUnique({
    where: {
      submissionId_answerKeyVersionId: {
        submissionId,
        answerKeyVersionId,
      },
    },
  });

  if (existingResult) return existingResult;

  const answerMap = new Map(
    submission.answers.map((answer) => [
      answer.questionId,
      answer.answer.trim().toLowerCase(),
    ])
  );

  let totalMarks = 0;
  let maxMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;

  for (const item of answerKey.items) {
    const marks = Number(item.marks);
    maxMarks += marks;

    const submittedAnswer = answerMap.get(item.questionId);

    if (!submittedAnswer) {
      unansweredCount++;
    } else if (
      submittedAnswer === item.correctAnswer.trim().toLowerCase()
    ) {
      correctCount++;
      totalMarks += marks;
    } else {
      incorrectCount++;
    }
  }

  return prisma.evaluationResult.create({
    data: {
      submissionId,
      answerKeyVersionId,
      totalMarks,
      maxMarks,
      correctCount,
      incorrectCount,
      unansweredCount,
    },
  });
}

export async function rescoreExam(
  examId: string,
  answerKeyVersionId: string
) {
  const answerKey = await prisma.answerKeyVersion.findUnique({
    where: { id: answerKeyVersionId },
  });

  if (!answerKey || answerKey.examId !== examId) {
    throw new Error("Valid answer key version not found for this exam");
  }

  if (answerKey.status !== "PUBLISHED") {
    throw new Error("Answer key must be published before rescoring");
  }

  const submissions = await prisma.examSubmission.findMany({
    where: { examId },
    select: { id: true },
  });

  for (const submission of submissions) {
    await evaluateSubmission(submission.id, answerKeyVersionId);
  }

  return {
    examId,
    answerKeyVersionId,
    evaluatedCount: submissions.length,
  };
}