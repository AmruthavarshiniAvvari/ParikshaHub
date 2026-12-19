
import { Request, Response } from "express";
import prisma from "../config/database";

const validStatuses = ["SUCCESS", "FAILED"];

function isDuplicateError(error: any) {
  return error?.code === "P2002";
}

// Creates a payment before the provider callback arrives.
export async function createPaymentIntent(
  req: Request,
  res: Response
) {
  try {
    const { candidateId, amount } = req.body;

    if (!candidateId || amount === undefined || Number(amount) <= 0) {
      return res.status(400).json({
        message: "Valid candidateId and amount are required",
      });
    }

    const payment = await prisma.payment.create({
      data: {
        candidateId,
        amount,
        status: "PENDING",
      },
    });

    return res.status(201).json({
      message: "Payment intent created",
      paymentId: payment.id,
      status: payment.status,
    });
  } catch (error: any) {
    console.error("Payment intent error:", error);

    return res.status(500).json({
      message: "Payment intent creation failed",
    });
  }
}

// Processes callbacks for an existing payment.
async function processExistingPaymentCallback(
  paymentId: string,
  providerEventId: string,
  status: "SUCCESS" | "FAILED",
  res: Response
) {
  const existingCallback = await prisma.paymentCallback.findUnique({
    where: { providerEventId },
  });

  if (existingCallback) {
    return res.status(200).json({
      message: "Duplicate callback ignored",
      duplicate: true,
      paymentId: existingCallback.paymentId,
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
    });

    if (!payment) {
      return null;
    }

    await tx.paymentCallback.create({
      data: {
        paymentId,
        providerEventId,
        status,
      },
    });

    let updatedPayment = payment;

    // SUCCESS can recover a previously FAILED payment.
    // FAILED must never downgrade an already successful payment.
    if (
      (status === "SUCCESS" && payment.status !== "SUCCESS") ||
      (status === "FAILED" && payment.status === "PENDING")
    ) {
      updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: { status },
      });
    }

    // Create the success event only once per payment.
    if (status === "SUCCESS" && payment.status !== "SUCCESS") {
      await tx.outboxEvent.create({
        data: {
          eventType: "payment.success",
          dedupeKey: `payment-success:${payment.id}`,
          payload: {
            paymentId: payment.id,
            candidateId: payment.candidateId,
            amount: payment.amount.toString(),
          },
        },
      });
    }

    return updatedPayment;
  });

  if (!result) {
    return res.status(404).json({
      message: "Payment not found",
    });
  }

  return res.status(200).json({
    message: "Payment callback processed",
    duplicate: false,
    paymentId: result.id,
    status: result.status,
  });
}

// Supports both the new callback format and the existing E2E format.
export async function handlePaymentCallback(
  req: Request,
  res: Response
) {
  try {
    const { paymentId, candidateId, amount, providerEventId, status } =
      req.body;

    if (!providerEventId || !status) {
      return res.status(400).json({
        message: "Missing providerEventId or status",
      });
    }

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid payment status",
      });
    }

    // New callback format: paymentId + providerEventId + status.
    if (paymentId) {
      return await processExistingPaymentCallback(
        paymentId,
        providerEventId,
        status,
        res
      );
    }

    // Legacy callback format retained for existing integrations and E2E.
    if (!candidateId || amount === undefined || Number(amount) <= 0) {
      return res.status(400).json({
        message: "Missing valid payment fields",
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

      await tx.paymentCallback.create({
        data: {
          paymentId: payment.id,
          providerEventId,
          status,
        },
      });

      if (status === "SUCCESS") {
        await tx.outboxEvent.create({
          data: {
            eventType: "payment.success",
            dedupeKey: `payment-success:${payment.id}`,
            payload: {
              paymentId: payment.id,
              candidateId,
              amount: payment.amount.toString(),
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
      status: result.status,
    });
  } catch (error: any) {
    if (isDuplicateError(error)) {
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
