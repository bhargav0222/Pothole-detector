import { Router, Request, Response } from "express";
import { z } from "zod";
import { validate } from "../middleware/validate";
import prisma from "../config/database";
import logger from "../config/logger";
import { checkAndGenerateTender } from "../services/tenderService";
import { recordAiRoadAnalysis, RoadCondition } from "../services/roadIssueRegistry";

import crypto from "crypto";

const router = Router();

const mlWebhookSchema = z.object({
  report_id: z.string().uuid(),
  is_valid: z.boolean(),
  confidence_score: z.number().min(0).max(1),
  condition: z.enum(["pothole", "crack", "unpaved_or_heavy_damage"]).optional(),
  severity_score: z.number().min(0).max(100).optional(),
  estimated_pothole_count: z.number().int().min(0).max(100).optional(),
  model_version: z.string().max(128).optional(),
  details: z.record(z.unknown()).optional(),
});

function verifyInternalApiKey(req: Request, res: Response, next: Function): void {
  const webhookSecret = process.env.ML_WEBHOOK_SECRET;
  if (!webhookSecret) {
    res.status(500).json({ error: "Webhook not configured on server" });
    return;
  }
  const apiKey = req.headers["x-api-key"];
  if (typeof apiKey !== "string") {
    res.status(401).json({ error: "Invalid API key" });
    return;
  }

  const expectedBuffer = Buffer.from(webhookSecret);
  const actualBuffer = Buffer.from(apiKey);

  if (expectedBuffer.length !== actualBuffer.length || !crypto.timingSafeEqual(expectedBuffer, actualBuffer)) {
    res.status(401).json({ error: "Invalid API key" });
    return;
  }
  next();
}

router.post(
  "/ml-validation",
  verifyInternalApiKey,
  validate(mlWebhookSchema),
  async (req: Request, res: Response) => {
    try {
      const { report_id, is_valid, condition, severity_score, estimated_pothole_count, confidence_score, model_version, details } = req.body;

      if (condition && severity_score !== undefined && estimated_pothole_count !== undefined) {
        const result = await recordAiRoadAnalysis(report_id, {
          condition: condition as RoadCondition,
          severityScore: severity_score,
          potholeCount: is_valid ? estimated_pothole_count : 0,
          confidence: confidence_score,
          modelVersion: model_version,
          details,
        });
        return res.json({ success: true, canonical_issue_id: result.issueId, reused_existing_issue: result.reused });
      }

      const newStatus = is_valid ? "verified" : "rejected";
      const report: any[] = await prisma.$queryRawUnsafe(`
        UPDATE potholes
        SET status = $1::text::"ReportStatus"
        WHERE id = $2::uuid
        RETURNING block_id
      `, newStatus, report_id);

      let tenderGenerated = false;

      if (is_valid && report[0]?.block_id) {
        tenderGenerated = await checkAndGenerateTender(report[0].block_id);
      }

      res.json({ success: true, tender_generated: tenderGenerated });
    } catch (err: any) {
      logger.error({ err }, "ML webhook error");
      return res.status(500).json({ error: "Failed to process ML validation" });
    }
  }
);

export default router;
