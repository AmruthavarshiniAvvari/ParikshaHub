import { Router } from "express";

import {
  createQuestions,
  createAnswerKeyVersion,
  publishAnswerKey,
  submitAnswers,
  rescoreExamResults,
  getCandidateResults,
} from "../controllers/scoringController";

const router = Router();

router.post("/exams/:examId/questions", createQuestions);

router.post("/exams/:examId/answer-keys", createAnswerKeyVersion);

router.post("/answer-keys/:versionId/publish", publishAnswerKey);

router.post("/exams/:examId/submissions", submitAnswers);

router.post(
  "/exams/:examId/answer-keys/:versionId/rescore",
  rescoreExamResults
);

router.get("/submissions/:submissionId/results", getCandidateResults);

export default router;