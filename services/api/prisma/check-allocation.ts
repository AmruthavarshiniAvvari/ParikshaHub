import dotenv from "dotenv";
import prisma from "../src/config/database";

dotenv.config();

async function main() {
  const allocations = await prisma.allocation.findMany({
    include: {
      candidate: {
        select: {
          id: true,
          name: true,
          email: true,
          preferredCity: true,
          accessibilityRequired: true
        }
      },
      centre: {
        select: {
          name: true,
          city: true,
          totalCapacity: true,
          accessibleCapacity: true
        }
      }
    },
    orderBy: { allocatedAt: "asc" }
  });

  console.log(JSON.stringify(allocations, null, 2));

  const counts = await prisma.allocation.groupBy({
    by: ["centreId", "accessibleSeat"],
    _count: { _all: true }
  });

  console.log("\nCAPACITY COUNTS:");
  console.log(JSON.stringify(counts, null, 2));
}

main()
  .catch(console.error)
  .finally(async () => prisma.$disconnect());