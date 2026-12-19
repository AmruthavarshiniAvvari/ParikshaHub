import { Router } from "express";
import { getExamCapacityController } from "../controllers/capacityController";

const router = Router();

router.get("/:examId/capacity", getExamCapacityController);

export default router;
