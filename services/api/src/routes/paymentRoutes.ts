import { Router } from "express";
import {
  createPaymentIntent,
  handlePaymentCallback,
} from "../controllers/paymentController";

const router = Router();

router.post("/intent", createPaymentIntent);
router.post("/callback", handlePaymentCallback);

export default router;