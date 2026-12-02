import dotenv from "dotenv";
dotenv.config();

import logger from "./config/logger";

const REQUIRED_ENV_VARS = [
  "JWT_SECRET",
  "JWT_REFRESH_SECRET",
  "JWT_RESET_SECRET",
  "DATABASE_URL",
] as const;
for (const key of REQUIRED_ENV_VARS) {
  if (!process.env[key]) {
    logger.fatal(`Environment variable ${key} is not set.`);
    process.exit(1);
  }
}

process.on("uncaughtException", (err) => {
  logger.fatal(err, "Uncaught exception");
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  logger.fatal(reason, "Unhandled promise rejection");
  process.exit(1);
});

import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import path from "path";
import fs from "fs";
import prisma from "./config/database";
import { authenticate } from "./middleware/auth";
import uploadRoutes from "./routes/uploads";
import localUploadRoutes from "./routes/localUploads";
import authRoutes from "./routes/auth";
import reportRoutes from "./routes/reports";
import webhookRoutes from "./routes/webhooks";
import adminRoutes from "./routes/admin";
import mapRoutes from "./routes/map";

const app = express();
const uploadsDir = path.resolve(process.cwd(), "uploads");
const PORT = process.env.PORT || 4000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", "https://*.tile.openstreetmap.org", "https://*.basemaps.cartocdn.com", "https://raw.githubusercontent.com"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'", FRONTEND_URL],
    },
  },
}));

app.use("/uploads", (req: Request, res: Response, next: NextFunction) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov"];
  const ext = path.extname(req.path).toLowerCase();
  if (req.method === "GET" && !allowedExtensions.includes(ext)) {
    return res.status(404).json({ error: "Not found" });
  }
  next();
}, express.static(uploadsDir));
const rawFrontendUrls = process.env.FRONTEND_URL || "http://localhost:3000,http://localhost:3001,https://pothole-reporter-blue.vercel.app";
const allowedOrigins = rawFrontendUrls.split(",").map((u) => u.trim().replace(/\/$/, ""));

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const normalized = origin.replace(/\/$/, "");
    if (
      allowedOrigins.includes(normalized) ||
      allowedOrigins.includes("*") ||
      normalized.endsWith(".vercel.app") ||
      normalized.startsWith("http://localhost:")
    ) {
      return callback(null, true);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization", "X-API-Key", "X-Client-Platform"],
}));

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use("/api/v1/files", authenticate, express.static(uploadsDir));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use((req: Request, _res: Response, next: NextFunction) => {
  logger.info({ method: req.method, url: req.url }, "incoming request");
  next();
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/uploads", uploadRoutes);
app.use("/api/v1/uploads", localUploadRoutes);
app.use("/api/v1/reports", reportRoutes);
app.use("/api/v1/webhooks", webhookRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/map", mapRoutes);

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: "error", message: "Database connection failed" });
  }
});

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error(err, "Unhandled error in request");
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  logger.info(`Backend running on http://localhost:${PORT}`);
});

export default app;
