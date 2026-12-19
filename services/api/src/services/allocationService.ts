import { Prisma, Allocation } from "../generated/prisma/client";
import prisma from "../config/database";
import { enqueueAdmitCardIfEligible } from "./admitCardOutbox";
import { invalidateExamCapacityCache } from "./capacityService";

export class AllocationError extends Error {
  constructor(
    message: string,
    public statusCode: number
  ) {
    super(message);
  }
}

export async function allocateCandidate(
  candidateId: string,
  examId: string
): Promise<Allocation> {
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      const allocation = await prisma.$transaction(
        async (tx) => {
          const candidate = await tx.candidate.findUnique({
            where: { id: candidateId },
            include: { allocation: true },
          });

          if (!candidate) {
            throw new AllocationError("Candidate not found", 404);
          }

          if (candidate.allocation) {
  await enqueueAdmitCardIfEligible(tx, candidateId);
  return candidate.allocation;
}

          if (candidate.examId && candidate.examId !== examId) {
            throw new AllocationError(
              "Candidate is registered for another exam",
              409
            );
          }

          const exam = await tx.exam.findUnique({
            where: { id: examId },
            include: {
              centres: {
                orderBy: [
                  { city: "asc" },
                  { name: "asc" },
                  { code: "asc" },
                  { id: "asc" },
                ],
              },
            },
          });

          if (!exam) {
            throw new AllocationError("Exam not found", 404);
          }

          if (!candidate.examId) {
            await tx.candidate.update({
              where: { id: candidateId },
              data: { examId },
            });
          }

          const orderedCentres = [...exam.centres].sort((a, b) => {
  const aPreferred =
    a.city.toLowerCase() === (candidate.preferredCity || "").toLowerCase();
  const bPreferred =
    b.city.toLowerCase() === (candidate.preferredCity || "").toLowerCase();

  return (
    Number(bPreferred) - Number(aPreferred) ||
    a.city.localeCompare(b.city) ||
    a.name.localeCompare(b.name) ||
    a.code.localeCompare(b.code) ||
    a.id.localeCompare(b.id)
  );
});

for (const centre of orderedCentres) {
            const counts = await tx.allocation.groupBy({
              by: ["accessibleSeat"],
              where: { centreId: centre.id },
              _count: { _all: true },
            });

            const accessibleUsed =
              counts.find((item) => item.accessibleSeat)?._count._all ?? 0;

            const generalUsed =
              counts.find((item) => !item.accessibleSeat)?._count._all ?? 0;

            const hasCapacity = candidate.accessibilityRequired
              ? accessibleUsed < centre.accessibleCapacity
              : generalUsed <
                centre.totalCapacity - centre.accessibleCapacity;

            if (!hasCapacity) continue;

            const allocation = await tx.allocation.create({
  data: {
    candidateId,
    centreId: centre.id,
    accessibleSeat: candidate.accessibilityRequired,
  },
});

await enqueueAdmitCardIfEligible(tx, candidateId);

return allocation;
          }

          throw new AllocationError(
            "No suitable exam centre has available capacity",
            409
          );
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        }
      );

      await invalidateExamCapacityCache(examId);

      return allocation;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034" &&
        attempt < 15
      ) {
        const backoffMs = Math.min(25 * Math.pow(2, attempt - 1), 1000);
        const jitterMs = Math.floor(Math.random() * 100);

        await new Promise(resolve =>
          setTimeout(resolve, backoffMs + jitterMs)
        );

        continue;
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existing = await prisma.allocation.findUnique({
          where: { candidateId },
        });

        if (existing) return existing;
      }

      throw error;
    }
  }

  throw new AllocationError(
    "Allocation could not be completed. Please retry.",
    503
  );
}





