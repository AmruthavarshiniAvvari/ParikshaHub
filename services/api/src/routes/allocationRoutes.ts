import { Router } from "express";
import { allocateCandidateController } from "../controllers/allocationController";

const router = Router();

router.post("/", allocateCandidateController);

export default router;