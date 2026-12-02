import fs from "fs/promises";
import path from "path";
import prisma from "../config/database";
import logger from "../config/logger";
import { matchImagesWithAiService } from "./imageMatchingService";

export type RoadCondition = "pothole" | "crack" | "unpaved_or_heavy_damage";

export interface AiRoadAnalysis {
  condition: RoadCondition;
  severityScore: number;
  potholeCount: number;
  confidence: number;
  modelVersion?: string;
  details?: Record<string, unknown>;
}

interface IssueRow {
  id: string;
}

function deduplicationRadiusMeters() {
  const configured = Number(process.env.ROAD_ISSUE_DEDUP_RADIUS_METERS || 15);
  return Number.isFinite(configured) ? Math.min(Math.max(configured, 1), 50) : 15;
}

/**
 * A second capture near an active issue becomes evidence for its existing map
 * marker. GPS positions are compared in metres because exact coordinates vary.
 */
export async function attachToNearbyRoadIssue(input: {
  reportId: string;
  latitude: number;
  longitude: number;
}) {
  const radius = deduplicationRadiusMeters();
  const matches = await prisma.$queryRawUnsafe<IssueRow[]>(
    `SELECT id
       FROM road_issues
      WHERE status = 'active'
        AND ST_DWithin(
          location::geography,
          ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
          $3
        )
      ORDER BY ST_Distance(
        location::geography,
        ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
      )
      LIMIT 1`,
    input.longitude,
    input.latitude,
    radius,
  );

  const match = matches[0];
  if (!match) return null;

  await prisma.$transaction([
    prisma.$executeRawUnsafe(
      `UPDATE potholes
          SET canonical_issue_id = $1::uuid,
              deduplication_state = 'reused',
              status = 'verified'
        WHERE id = $2::uuid`,
      match.id,
      input.reportId,
    ),
    prisma.$executeRawUnsafe(
      `UPDATE road_issues
          SET evidence_count = evidence_count + 1,
              last_detected_at = NOW()
        WHERE id = $1::uuid`,
      match.id,
    ),
  ]);

  return { issueId: match.id, radiusMeters: radius };
}

/** Called by the private AI callback after a new capture has been analysed. */
export async function recordAiRoadAnalysis(
  reportId: string,
  analysis: AiRoadAnalysis,
  uploadedFilePath?: string,
) {
  const report = await prisma.$queryRawUnsafe<Array<{ latitude: number; longitude: number }>>(
    `SELECT ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude
       FROM potholes WHERE id = $1::uuid`,
    reportId,
  );
  const location = report[0];
  if (!location) throw new Error("Report not found");

  const aiResult = JSON.stringify(analysis);
  if (analysis.potholeCount < 1) {
    await prisma.$executeRawUnsafe(
      `UPDATE potholes
          SET status = 'rejected', deduplication_state = 'not_an_issue', ai_result = $1::jsonb
        WHERE id = $2::uuid`,
      aiResult,
      reportId,
    );
    return { issueId: null, reused: false };
  }

  const nearby = await prisma.$queryRawUnsafe<IssueRow[]>(
    `SELECT id FROM road_issues
      WHERE status = 'active' AND condition = $1
        AND ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, $4)
      ORDER BY ST_Distance(location::geography, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography)
      LIMIT 1`,
    analysis.condition,
    Number(location.longitude),
    Number(location.latitude),
    deduplicationRadiusMeters(),
  );

  const existing = nearby[0];
  let isDuplicate = false;

  if (existing && uploadedFilePath) {
    try {
      const prior = await prisma.$queryRawUnsafe<Array<{ image_s3_key: string; detections?: any }>>(
        `SELECT image_s3_key, ai_result->'details'->'detections' AS detections
           FROM potholes
          WHERE canonical_issue_id = $1::uuid
            AND image_s3_key IS NOT NULL
          ORDER BY created_at ASC
          LIMIT 1`,
        existing.id,
      );
      if (prior[0]?.image_s3_key) {
        const cleanKey = prior[0].image_s3_key.replace(/^uploads\//, "");
        const priorFilePath = path.join(__dirname, "../../uploads", cleanKey);
        const exists = await fs.access(priorFilePath).then(() => true).catch(() => false);
        if (exists) {
          const currentDetections = (analysis.details as any)?.detections || [];
          const priorDetections = prior[0]?.detections || [];

          const matchResult = await matchImagesWithAiService(
            uploadedFilePath,
            priorFilePath,
            currentDetections,
            priorDetections,
            140,
            0.82
          );
          if (matchResult) {
            isDuplicate = matchResult.is_duplicate;
            logger.info(
              {
                reportId,
                existingIssueId: existing.id,
                isDuplicate,
                numMatches: matchResult.num_matches,
                inliers: matchResult.inliers_count,
                score: matchResult.match_score,
                engine: matchResult.engine,
              },
              "Server-side LightGlue pothole region duplicate image matching evaluated",
            );
          }
        }
      }
    } catch (err) {
      logger.warn({ err, reportId }, "Error running image matcher against existing issue");
    }
  }

  if (existing && isDuplicate) {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(
        `UPDATE road_issues
            SET severity_score = GREATEST(COALESCE(severity_score, 0), $1),
                pothole_count = GREATEST(pothole_count, $2),
                confidence = GREATEST(COALESCE(confidence, 0), $3),
                model_version = COALESCE($4, model_version),
                analysis = $5::jsonb,
                evidence_count = evidence_count + 1,
                last_detected_at = NOW()
          WHERE id = $6::uuid`,
        analysis.severityScore,
        analysis.potholeCount,
        analysis.confidence,
        analysis.modelVersion || null,
        aiResult,
        existing.id,
      ),
      prisma.$executeRawUnsafe(
        `UPDATE potholes
            SET status = 'verified', canonical_issue_id = $1::uuid,
                deduplication_state = 'reused', ai_result = $2::jsonb
          WHERE id = $3::uuid`,
        existing.id,
        aiResult,
        reportId,
      ),
    ]);
    return { issueId: existing.id, reused: true };
  }

  const created = await prisma.$queryRawUnsafe<IssueRow[]>(
    `INSERT INTO road_issues (
       condition, location, severity_score, pothole_count, confidence,
       model_version, analysis
     ) VALUES (
       $1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4, $5, $6, $7, $8::jsonb
     ) RETURNING id`,
    analysis.condition,
    Number(location.longitude),
    Number(location.latitude),
    analysis.severityScore,
    analysis.potholeCount,
    analysis.confidence,
    analysis.modelVersion || null,
    aiResult,
  );
  const issue = created[0];
  await prisma.$executeRawUnsafe(
    `UPDATE potholes
        SET status = 'verified', canonical_issue_id = $1::uuid, ai_result = $2::jsonb
      WHERE id = $3::uuid`,
    issue.id,
    aiResult,
    reportId,
  );
  return { issueId: issue.id, reused: false };
}
