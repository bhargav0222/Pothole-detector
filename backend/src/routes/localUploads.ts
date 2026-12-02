import { Router, Request, Response } from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import { v4 as uuid } from "uuid";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { uploadLimiter } from "../middleware/rateLimiter";
import logger from "../config/logger";
import { AuthenticatedRequest } from "../types";
import prisma from "../config/database";
import { attachToNearbyRoadIssue } from "../services/roadIssueRegistry";
import { analyzeEvidenceWithPrivateAi } from "../services/privateAiService";

const router = Router();

const storage = multer.diskStorage({
  destination: path.join(__dirname, "../../uploads"),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuid()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image files are allowed"));
      return;
    }
    cb(null, true);
  },
});

const evidenceUpload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/") && !file.mimetype.startsWith("video/")) {
      cb(new Error("Only video and image files are allowed"));
      return;
    }
    cb(null, true);
  },
});

const locationSampleSchema = z.object({
  elapsedMs: z.number().int().min(0),
  capturedAt: z.string().datetime(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().nullable(),
  altitude: z.number().nullable(),
  heading: z.number().nullable(),
  speed: z.number().nullable(),
});

const motionVectorSchema = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});

const evidenceMetadataSchema = z.object({
  schemaVersion: z.literal(1),
  captureId: z.string().min(8).max(100),
  mode: z.enum(["single", "road"]),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  durationMs: z.number().int().positive(),
  locationTrack: z.array(locationSampleSchema).min(1),
  motionTrack: z.array(z.object({
    elapsedMs: z.number().int().min(0),
    capturedAt: z.string().datetime(),
    accelerometer: motionVectorSchema.optional(),
    gyroscope: motionVectorSchema.optional(),
  })),
  captureEndReason: z.enum(["manual", "stationary"]).optional(),
  movementDetected: z.boolean().optional(),
}).superRefine((metadata, context) => {
  if (metadata.mode === "single" && metadata.locationTrack.length !== 1) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["locationTrack"],
      message: "A single photo requires exactly one coordinate",
    });
  }

  const timelines = [metadata.locationTrack, metadata.motionTrack];
  for (const timeline of timelines) {
    for (let index = 1; index < timeline.length; index += 1) {
      if (timeline[index].elapsedMs < timeline[index - 1].elapsedMs) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Evidence timelines must be ordered by elapsedMs",
        });
        return;
      }
    }
    if (timeline.some((sample) => sample.elapsedMs > metadata.durationMs + 5000)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Evidence timeline exceeds the capture duration",
      });
      return;
    }
  }
});

router.post(
  "/local",
  authenticate,
  uploadLimiter,
  (req: Request, res: Response) => {
    upload.single("file")(req, res, (err: any) => {
      if (err) {
        logger.error({ err }, "Local upload error");
        res.status(400).json({ error: err.message || "Upload failed" });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "No file provided" });
        return;
      }
      const key = `uploads/${req.file.filename}`;
      res.json({ uploadUrl: "", key });
    });
  }
);

router.post(
  "/evidence",
  authenticate,
  uploadLimiter,
  (req: Request, res: Response) => {
    evidenceUpload.single("media")(req, res, async (err: any) => {
      if (err) {
        logger.error({ err }, "Evidence upload error");
        return res.status(400).json({ error: err.message || "Upload failed" });
      }
      if (!req.file) {
        return res.status(400).json({ error: "No photo or video was provided" });
      }

      const parsedJson = (() => {
        try {
          return JSON.parse(String(req.body.metadata || ""));
        } catch {
          return null;
        }
      })();
      const parsed = evidenceMetadataSchema.safeParse(parsedJson);
      const mediaMatchesMode = parsed.success && (
        (parsed.data.mode === "single" && req.file.mimetype.startsWith("image/")) ||
        (parsed.data.mode === "road" && req.file.mimetype.startsWith("video/"))
      );
      if (!parsed.success || !mediaMatchesMode) {
        await fs.promises.unlink(req.file.path).catch(() => undefined);
        return res.status(400).json({
          error: parsed.success
            ? "The media type does not match the capture mode"
            : "Invalid evidence metadata",
        });
      }

      const metadataFilename = `${path.parse(req.file.filename).name}.json`;
      const privateMetadataDir = path.join(path.dirname(req.file.path), ".metadata");
      await fs.promises.mkdir(privateMetadataDir, { recursive: true });
      const metadataPath = path.join(privateMetadataDir, metadataFilename);
      try {
        const authenticatedRequest = req as AuthenticatedRequest;
        const evidenceEnvelope = {
          evidenceId: parsed.data.captureId,
          reporterId: authenticatedRequest.user!.userId,
          receivedAt: new Date().toISOString(),
          mediaKey: `uploads/${req.file.filename}`,
          capture: parsed.data,
        };
        await fs.promises.writeFile(metadataPath, JSON.stringify(evidenceEnvelope, null, 2), "utf8");
        const firstLocation = parsed.data.locationTrack[0];
        const report: any[] = await prisma.$queryRawUnsafe(`
          INSERT INTO potholes (
            id, reporter_id, image_s3_key, report_type, evidence_metadata,
            location, address_notes, status, created_at
          )
          VALUES (
            gen_random_uuid(), $1::uuid, $2, $3, $4::jsonb,
            ST_SetSRID(ST_MakePoint($5, $6), 4326), NULL, 'pending', NOW()
          )
          RETURNING id, status
        `,
        authenticatedRequest.user!.userId,
        evidenceEnvelope.mediaKey,
        parsed.data.mode,
        JSON.stringify(parsed.data),
        firstLocation.longitude,
        firstLocation.latitude);
        // Always run AI detection on every uploaded evidence.
        // Spatial deduplication and merging is handled in recordAiRoadAnalysis AFTER AI confirms it is a pothole.
        void analyzeEvidenceWithPrivateAi({
          reportId: report[0].id,
          filePath: req.file.path,
          mediaType: req.file.mimetype,
          mode: parsed.data.mode,
          latitude: firstLocation.latitude,
          longitude: firstLocation.longitude,
        });

        return res.status(201).json({
          evidence_id: parsed.data.captureId,
          report_id: report[0].id,
          media_key: `uploads/${req.file.filename}`,
          metadata_key: `uploads/.metadata/${metadataFilename}`,
          status: "pending",
          analysis_state: "processing",
          canonical_issue_id: null,
        });
      } catch (writeError) {
        await fs.promises.unlink(req.file.path).catch(() => undefined);
        await fs.promises.unlink(metadataPath).catch(() => undefined);
        logger.error({ err: writeError }, "Evidence metadata write error");
        return res.status(500).json({ error: "Could not store evidence metadata" });
      }
    });
  }
);

export default router;
