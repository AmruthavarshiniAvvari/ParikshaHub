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

  // Fetch exam and centre metadata without loading allocation records.
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      centres: {
        orderBy: { city: "asc" },
      },
    },
  });

  if (!exam) {
    return null;
  }

  const centreIds = exam.centres.map((centre) => centre.id);

  // Let PostgreSQL aggregate allocation counts.
  const allocationGroups = centreIds.length
    ? await prisma.allocation.groupBy({
        by: ["centreId", "accessibleSeat"],
        where: {
          centreId: {
            in: centreIds,
          },
        },
        _count: {
          _all: true,
        },
      })
    : [];

  const allocationCounts = new Map<
    string,
    { accessible: number; general: number }
  >();

  for (const group of allocationGroups) {
    const counts = allocationCounts.get(group.centreId) ?? {
      accessible: 0,
      general: 0,
    };

    if (group.accessibleSeat) {
      counts.accessible = group._count._all;
    } else {
      counts.general = group._count._all;
    }

    allocationCounts.set(group.centreId, counts);
  }

  const centres = exam.centres.map((centre) => {
    const counts = allocationCounts.get(centre.id) ?? {
      accessible: 0,
      general: 0,
    };

    const accessibleAllocated = counts.accessible;
    const generalAllocated = counts.general;
    const totalAllocated = accessibleAllocated + generalAllocated;

    const generalCapacity =
      centre.totalCapacity - centre.accessibleCapacity;

    return {
      centreId: centre.id,
      centreName: centre.name,
      centreCode: centre.code,
      city: centre.city,

      totalCapacity: centre.totalCapacity,
      totalAllocated,
      totalRemaining: centre.totalCapacity - totalAllocated,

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
