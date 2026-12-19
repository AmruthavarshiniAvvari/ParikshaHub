import { Request, Response } from "express";
import {
  allocateCandidate,
  AllocationError,
} from "../services/allocationService";

export async function allocateCandidateController(
  req: Request,
  res: Response
) {
  try {
    const { candidateId, examId } = req.body;

    if (!candidateId || !examId) {
      return res.status(400).json({
        message: "candidateId and examId are required",
      });
    }

    const allocation = await allocateCandidate(candidateId, examId);

    return res.status(200).json({
      message: "Candidate allocated successfully",
      allocation,
    });
  } catch (error) {
    if (error instanceof AllocationError) {
      return res.status(error.statusCode).json({
        message: error.message,
      });
    }

    console.error("Allocation error:", error);

    return res.status(500).json({
      message: "Allocation failed",
    });
  }
}