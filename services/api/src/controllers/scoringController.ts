import { Request, Response } from "express";
import prisma from "../config/database";
import { rescoreExam } from "../services/scoringService";

function getRouteParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

// Create questions for an exam.
export async function createQuestions(req: Request, res: Response) {
  try {
    const examId = getRouteParam(req.params.examId);
    const { questions } = req.body;

    if (!examId) {
      return res.status(400).json({ message: "Exam ID is required" });
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        message: "At least one question is required",
      });
    }

    const exam = await prisma.exam.findUnique({
      where: { id: examId },
    });

    if (!exam) {
      return res.status(404).json({ message: "Exam not found" });
    }

    const created = await prisma.$transaction(async (tx) => {
      const result = [];

      for (const question of questions) {
        if (
          !Number.isInteger(question.questionNumber) ||
          question.questionNumber < 1
        ) {
          throw new Error("Invalid question number");
        }

        const item = await tx.examQuestion.create({
          data: {
            examId,
            questionNumber: question.questionNumber,
            prompt: question.prompt ?? null,
          },
        });

        result.push(item);
      }

      return result;
    });

    return res.status(201).json({
      message: "Questions created",
      questions: created,
    });
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error
          ? error.message
          : "Question creation failed",
    });
  }
}

// Create a new draft answer-key version.
export async function createAnswerKeyVersion(req: Request, res: Response) {
  try {
    const examId = getRouteParam(req.params.examId);
    const { items } = req.body;

    if (!examId) {
      return res.status(400).json({ message: "Exam ID is required" });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "Answer-key items are required",
      });
    }

    const exam = await prisma.exam.findUnique({
      where: { id: examId },
    });

    if (!exam) {
      return res.status(404).json({ message: "Exam not found" });
    }

    const questionIds = items.map((item: any) => item.questionId);

    if (new Set(questionIds).size !== questionIds.length) {
      return res.status(400).json({
        message: "Duplicate questions in answer key",
      });
    }

    const questions = await prisma.examQuestion.findMany({
      where: {
        id: { in: questionIds },
        examId,
      },
    });

    if (questions.length !== items.length) {
      return res.status(400).json({
        message: "One or more questions do not belong to this exam",
      });
    }

    for (const item of items) {
      if (
        typeof item.correctAnswer !== "string" ||
        !item.correctAnswer.trim() ||
        !Number.isFinite(Number(item.marks)) ||
        Number(item.marks) <= 0
      ) {
        return res.status(400).json({
          message: "Each item requires a correct answer and positive marks",
        });
      }
    }

    const version = await prisma.$transaction(async (tx) => {
      const latest = await tx.answerKeyVersion.findFirst({
        where: { examId },
        orderBy: { version: "desc" },
      });

      const nextVersion = (latest?.version ?? 0) + 1;

      return tx.answerKeyVersion.create({
        data: {
          examId,
          version: nextVersion,
          items: {
            create: items.map((item: any) => ({
              questionId: item.questionId,
              correctAnswer: item.correctAnswer.trim(),
              marks: Number(item.marks),
            })),
          },
        },
        include: { items: true },
      });
    });

    return res.status(201).json({
      message: "Draft answer-key version created",
      answerKey: version,
    });
  } catch (error) {
    return res.status(400).json({
      message:
        error instanceof Error
          ? error.message
          : "Answer-key creation failed",
    });
  }
}

// Publish a draft answer key.
export async function publishAnswerKey(req: Request, res: Response) {
  try {
    const versionId = getRouteParam(req.params.versionId);

    if (!versionId) {
      return res.status(400).json({ message: "Version ID is required" });
    }

    const answerKey = await prisma.answerKeyVersion.findUnique({
      where: { id: versionId },
    });

    if (!answerKey) {
      return res.status(404).json({
        message: "Answer-key version not found",
      });
    }

    if (answerKey.status === "PUBLISHED") {
      return res.status(409).json({
        message: "Answer-key version is already published",
      });
    }

    const published = await prisma.answerKeyVersion.update({
      where: { id: versionId },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    return res.status(200).json({
      message: "Answer key published",
      answerKey: published,
    });
  } catch (error) {
    return res.status(500).json({
      message:
        error instanceof Error ? error.message : "Publishing failed",
    });
  }
}

// Submit candidate answers.
export async function submitAnswers(req: Request, res: Response) {
  try {
    const examId = getRouteParam(req.params.examId);
    const { candidateId, answers } = req.body;

    if (!examId) {
      return res.status(400).json({ message: "Exam ID is required" });
    }

    if (
      typeof candidateId !== "string" ||
      !Array.isArray(answers) ||
      answers.length === 0
    ) {
      return res.status(400).json({
        message: "Candidate ID and answers are required",
      });
    }

    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });

    if (!candidate || candidate.examId !== examId) {
      return res.status(400).json({
        message: "Candidate does not belong to this exam",
      });
    }

    const questionIds = answers.map((answer: any) => answer.questionId);

    if (new Set(questionIds).size !== questionIds.length) {
      return res.status(400).json({
        message: "Duplicate question answers are not allowed",
      });
    }

    const questions = await prisma.examQuestion.findMany({
      where: {
        id: { in: questionIds },
        examId,
      },
    });

    if (questions.length !== answers.length) {
      return res.status(400).json({
        message: "One or more questions do not belong to this exam",
      });
    }

    for (const answer of answers) {
      if (
        typeof answer.questionId !== "string" ||
        typeof answer.answer !== "string"
      ) {
        return res.status(400).json({
          message: "Invalid answer format",
        });
      }
    }

    const submission = await prisma.examSubmission.create({
      data: {
        examId,
        candidateId,
        answers: {
          create: answers.map((answer: any) => ({
            questionId: answer.questionId,
            answer: answer.answer.trim(),
          })),
        },
      },
      include: { answers: true },
    });

    return res.status(201).json({
      message: "Answers submitted",
      submission,
    });
  } catch (error) {
    return res.status(400).json({
      message: error instanceof Error ? error.message : "Submission failed",
    });
  }
}

// Rescore all submissions using a published answer-key version.
export async function rescoreExamResults(req: Request, res: Response) {
  try {
    const examId = getRouteParam(req.params.examId);
    const versionId = getRouteParam(req.params.versionId);

    if (!examId || !versionId) {
      return res.status(400).json({
        message: "Exam ID and answer-key version ID are required",
      });
    }

    const result = await rescoreExam(examId, versionId);

    return res.status(200).json({
      message: "Exam rescoring completed",
      ...result,
    });
  } catch (error) {
    return res.status(400).json({
      message: error instanceof Error ? error.message : "Rescoring failed",
    });
  }
}

// Retrieve a candidate's evaluation history.
export async function getCandidateResults(req: Request, res: Response) {
  try {
    const submissionId = getRouteParam(req.params.submissionId);

    if (!submissionId) {
      return res.status(400).json({
        message: "Submission ID is required",
      });
    }

    const results = await prisma.evaluationResult.findMany({
      where: { submissionId },
      include: {
        answerKeyVersion: {
          select: {
            version: true,
            status: true,
            publishedAt: true,
          },
        },
      },
      orderBy: { evaluatedAt: "asc" },
    });

    return res.status(200).json({
      submissionId,
      results,
    });
  } catch (error) {
    return res.status(500).json({
      message:
        error instanceof Error
          ? error.message
          : "Could not fetch results",
    });
  }
}