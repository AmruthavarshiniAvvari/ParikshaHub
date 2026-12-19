import express from "express";
import cors from "cors";
import helmet from "helmet";

import allocationRoutes from "./routes/allocationRoutes";
import paymentRoutes from "./routes/paymentRoutes";
import capacityRoutes from "./routes/capacityRoutes";
import scoringRoutes from "./routes/scoringRoutes";

import prisma from "./config/database";

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use("/api/payments", paymentRoutes);
app.use("/api/allocations", allocationRoutes);
app.use("/api/exams", capacityRoutes);
app.use("/api/scoring", scoringRoutes);

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "healthy",
      service: "parikshahub-api",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      status: "unhealthy",
      database: "disconnected",
    });
  }
});

app.get("/", (_req, res) => {
  res.json({ message: "Welcome to ParikshaHub API" });
});

export default app;