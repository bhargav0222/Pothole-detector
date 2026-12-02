import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import prisma from "../config/database";
import logger from "../config/logger";

const execFileAsync = promisify(execFile);

interface AiDetectionResult {
  ok: boolean;
  isPothole?: boolean;
  confidence?: number;
  detections?: Array<{
    classId: number;
    label: string;
    confidence: number;
  }>;
  error?: string;
}

const PROJECT_ROOT = path.resolve(__dirname, "../..");
const AI_DIR = path.join(PROJECT_ROOT, "ai");
const DEFAULT_MODEL_PATH = path.join(AI_DIR, "weights", "road_condition_yolov12n.pt");
const DETECT_SCRIPT_PATH = path.join(AI_DIR, "detect_json.py");
const UPLOADS_DIR = path.join(PROJECT_ROOT, "uploads");

function resolveProjectPath(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(PROJECT_ROOT, value);
}

function resolveLocalImagePath(imageKey: string): string | null {
  const normalized = imageKey.replace(/\\/g, "/");
  if (!normalized.startsWith("uploads/")) {
    return null;
  }

  const filename = path.basename(normalized);
  return path.join(UPLOADS_DIR, filename);
}

export async function detectPotholeInImage(imagePath: string): Promise<AiDetectionResult> {
  const pythonPath = process.env.AI_PYTHON_PATH || process.env.PYTHON_PATH || "python";
  const modelPath = process.env.AI_MODEL_PATH ? resolveProjectPath(process.env.AI_MODEL_PATH) : DEFAULT_MODEL_PATH;
  const confidence = process.env.AI_CONFIDENCE_THRESHOLD || "0.4";

  const { stdout } = await execFileAsync(
    pythonPath,
    [DETECT_SCRIPT_PATH, "--model", modelPath, "--source", imagePath, "--conf", confidence],
    {
      cwd: AI_DIR,
      timeout: Number(process.env.AI_DETECTION_TIMEOUT_MS || 120000),
      maxBuffer: 1024 * 1024,
    }
  );

  const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
  const jsonLine = lines[lines.length - 1];
  return JSON.parse(jsonLine) as AiDetectionResult;
}

export async function validateReportWithAi(reportId: string, imageKey: string): Promise<void> {
  try {
    const imagePath = resolveLocalImagePath(imageKey);
    if (!imagePath) {
      logger.warn({ reportId, imageKey }, "AI validation skipped for non-local image key");
      return;
    }

    if (!fs.existsSync(imagePath)) {
      logger.warn({ reportId, imagePath }, "AI validation image not found");
      return;
    }

    const result = await detectPotholeInImage(imagePath);
    if (!result.ok) {
      logger.warn({ reportId, error: result.error }, "AI validation failed");
      return;
    }

    const newStatus = result.isPothole ? "verified" : "rejected";
    await prisma.$queryRawUnsafe(`
      UPDATE potholes
      SET status = $1::text::"ReportStatus"
      WHERE id = $2::uuid
    `, newStatus, reportId);

    logger.info({
      reportId,
      status: newStatus,
      confidence: result.confidence,
      detections: result.detections?.length || 0,
    }, "AI validation completed");
  } catch (err) {
    logger.error({ err, reportId }, "AI validation error");
  }
}
