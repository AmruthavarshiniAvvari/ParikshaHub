import { Request, Response } from "express";
import { getExamCapacity } from "../services/capacityService";

export async function getExamCapacityController(
  req: Request,
  res: Response
) {
  try {
    const examId = Array.isArray(req.params.examId)
      ? req.params.examId[0]
      : req.params.examId;

    if (!examId) {
      return res.status(400).json({
        message: "Exam ID is required",
      });
    }

    const capacity = await getExamCapacity(examId);

    if (!capacity) {
      return res.status(404).json({
        message: "Examination not found",
      });
    }

    return res.status(200).json(capacity);
  } catch (error) {
    console.error("Capacity read error:", error);

    return res.status(500).json({
      message: "Unable to retrieve examination capacity",
    });
  }
}
