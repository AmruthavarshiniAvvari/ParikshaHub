import { Router } from "express";
import { handlePaymentCallback } from "../controllers/paymentController";

const router = Router();

router.post("/callback", handlePaymentCallback);

export default router;