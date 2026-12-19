import prisma from "../config/database";

export async function expirePendingPayments() {
  const timeoutMinutes = Number(
    process.env.PAYMENT_TIMEOUT_MINUTES || 15
  );

  const cutoff = new Date(
    Date.now() - timeoutMinutes * 60 * 1000
  );

  const result = await prisma.payment.updateMany({
    where: {
      status: "PENDING",
      createdAt: {
        lt: cutoff,
      },
    },
    data: {
      status: "FAILED",
    },
  });

  return result.count;
}
