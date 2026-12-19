import prisma from "../config/database";
import { getRedisClient } from "../config/redis";

const CACHE_TTL_SECONDS = 15;

export async function invalidateExamCapacityCache(examId: string) {
  try {
    const redis = await getRedisClient();
    await redis.del(`exam-capacity:${examId}`);
  } catch (error) {
    console.error("Redis cache invalidation failed:", error);
  }
}

export async function getExamCapacity(examId: string) {
  const cacheKey = `exam-capacity:${examId}`;

  // First, check Redis cache.
  try {
    const redis = await getRedisClient();
    const cached = await redis.get(cacheKey);

    if (cached) {
      return {
        ...JSON.parse(cached),
        source: "redis",
      };
    }
  } catch (error) {
    console.error("Redis cache read failed; using PostgreSQL:", error);
  }

  // PostgreSQL remains the source of truth.
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      centres: {
        include: {
          allocations: {
            select: {
              accessibleSeat: true,
            },
          },
        },
        orderBy: { city: "asc" },
      },
    },
  });

  if (!exam) {
    return null;
  }

  const centres = exam.centres.map((centre) => {
    const accessibleAllocated = centre.allocations.filter(
      (allocation) => allocation.accessibleSeat
    ).length;

    const generalAllocated =
      centre.allocations.length - accessibleAllocated;

    const generalCapacity =
      centre.totalCapacity - centre.accessibleCapacity;

    return {
      centreId: centre.id,
      centreName: centre.name,
      centreCode: centre.code,
      city: centre.city,

      totalCapacity: centre.totalCapacity,
      totalAllocated: centre.allocations.length,
      totalRemaining:
        centre.totalCapacity - centre.allocations.length,

      accessibleCapacity: centre.accessibleCapacity,
      accessibleAllocated,
      accessibleRemaining:
        centre.accessibleCapacity - accessibleAllocated,

      generalCapacity,
      generalAllocated,
      generalRemaining: generalCapacity - generalAllocated,
    };
  });

  const result = {
    examId: exam.id,
    examTitle: exam.title,
    examDate: exam.examDate,

    totalCapacity: centres.reduce(
      (sum, centre) => sum + centre.totalCapacity,
      0
    ),

    totalAllocated: centres.reduce(
      (sum, centre) => sum + centre.totalAllocated,
      0
    ),

    totalRemaining: centres.reduce(
      (sum, centre) => sum + centre.totalRemaining,
      0
    ),

    centres,
  };

  // Store the result in Redis for 15 seconds.
  try {
    const redis = await getRedisClient();

    await redis.set(cacheKey, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
  } catch (error) {
    console.error("Redis cache write failed:", error);
  }

  return {
    ...result,
    source: "postgresql",
  };
}
