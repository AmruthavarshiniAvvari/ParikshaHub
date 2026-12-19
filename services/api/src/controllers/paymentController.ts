import { Request, Response } from "express";
import prisma from "../config/database";

export async function handlePaymentCallback(
  req: Request,
  res: Response
) {
  try {
    const { candidateId, amount, providerEventId, status } = req.body;

    if (!candidateId || !amount || !providerEventId || !status) {
      return res.status(400).json({
        message: "Missing required payment fields",
      });
    }

    if (!["SUCCESS", "FAILED"].includes(status)) {
      return res.status(400).json({
        message: "Invalid payment status",
      });
    }

    const existing = await prisma.payment.findUnique({
      where: { providerEventId },
    });

    if (existing) {
      return res.status(200).json({
        message: "Duplicate callback ignored",
        duplicate: true,
        paymentId: existing.id,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          candidateId,
          amount,
          providerEventId,
          status,
        },
      });

      if (status === "SUCCESS") {
        await tx.outboxEvent.create({
          data: {
            eventType: "payment.success",
            payload: {
              paymentId: payment.id,
              candidateId,
              amount: amount.toString(),
            },
          },
        });
      }

      return payment;
    });

    return res.status(201).json({
      message: "Payment callback processed",
      duplicate: false,
      paymentId: result.id,
    });
  } catch (error: any) {
    // Handles concurrent duplicate callbacks using the database unique constraint.
    if (error.code === "P2002") {
      return res.status(200).json({
        message: "Duplicate callback ignored",
        duplicate: true,
      });
    }

    console.error("Payment callback error:", error);

    return res.status(500).json({
      message: "Payment callback processing failed",
    });
  }
}