import fs from "fs/promises";
import path from "path";
import logger from "../config/logger";

export interface MatchImagesResult {
  ok: boolean;
  engine: string;
  is_duplicate: boolean;
  num_matches: number;
  inliers_count: number;
  match_score: number;
  keypoints_a: number;
  keypoints_b: number;
}

function aiBaseUrl() {
  return (process.env.AI_SERVICE_URL || "http://172.31.26.131:8001/api/v1").replace(/\/+$/, "");
}

export async function matchImagesWithAiService(
  filePathA: string,
  filePathB: string,
  boxesA?: any[],
  boxesB?: any[],
  minMatches = 140,
  minScore = 0.82
): Promise<MatchImagesResult | null> {
  try {
    const [bytesA, bytesB] = await Promise.all([ fs.readFile(filePathA), fs.readFile(filePathB) ]);

    const form = new FormData();
    form.append("file_a", new Blob([bytesA], { type: "image/jpeg" }), path.basename(filePathA));
    form.append("file_b", new Blob([bytesB], { type: "image/jpeg" }), path.basename(filePathB));
    form.append("min_matches", String(minMatches));
    form.append("min_score", String(minScore));

    if (boxesA && boxesA.length > 0) {
      const formattedA = boxesA.map(b => b.box || b);
      form.append("boxes_a_json", JSON.stringify(formattedA));
    }
    if (boxesB && boxesB.length > 0) {
      const formattedB = boxesB.map(b => b.box || b);
      form.append("boxes_b_json", JSON.stringify(formattedB));
    }

    const headers: Record<string, string> = {};
    if (process.env.AI_SERVER_API_KEY) headers["X-API-Key"] = process.env.AI_SERVER_API_KEY;

    const response = await fetch(`${aiBaseUrl()}/match/pair`, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(Number(process.env.AI_REQUEST_TIMEOUT_MS || 30000)),
    });

    const result: any = await response.json().catch(() => ({}));
    if (!response.ok || result.ok === false) {
      logger.warn({ result, status: response.status }, "AI image matching service returned non-OK");
      return null;
    }

    return result as MatchImagesResult;
  } catch (err) {
    logger.warn({ err, filePathA, filePathB }, "AI image matching call failed");
    return null;
  }
}
