import { Router, Response } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { requireAdmin } from "../middleware/rbac";
import { validate } from "../middleware/validate";
import prisma from "../config/database";
import logger from "../config/logger";
import { getTenders, dispatchTenderForMandal } from "../services/tenderService";
import { generatePresignedDownloadUrl } from "../services/s3Service";
import { AuthenticatedRequest } from "../types";

const router = Router();

router.use(authenticate, requireAdmin);

// Administrative Scope & RBAC Helper
async function getAdminJurisdiction(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, district: true, locality: true, role: true },
  });
  const isMandalAdmin = Boolean(user?.locality);
  const isDistrictAdmin = Boolean(user?.district) && !isMandalAdmin;
  const isStateAdmin = !user?.district && !user?.locality;

  return {
    user,
    district: user?.district || null,
    mandal: user?.locality || null,
    level: isMandalAdmin ? ("mandal" as const) : isDistrictAdmin ? ("district" as const) : ("state" as const),
    canDispatchTender: isMandalAdmin || isStateAdmin,
    roleTitle: isMandalAdmin
      ? `Mandal Administrative Officer (${user?.locality})`
      : isDistrictAdmin
      ? `District Supervisory Officer (${user?.district})`
      : "State Super Administrator",
  };
}

router.get("/jurisdiction", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const info = await getAdminJurisdiction(req.user!.userId);
    res.json(info);
  } catch (err: any) {
    res.status(500).json({ error: "Failed to determine admin jurisdiction" });
  }
});

const statusFilterSchema = z.object({
  status: z.enum(["pending", "verified", "rejected", "fixed"]).optional(),
});

router.get("/reports", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const jurisdiction = await getAdminJurisdiction(req.user!.userId);
    const parsed = statusFilterSchema.safeParse(req.query);
    const status = parsed.success ? parsed.data.status : undefined;

    const filterDistrict = (req.query.district as string) || jurisdiction.district;
    const filterMandal = (req.query.mandal as string) || jurisdiction.mandal;

    let query = `
      SELECT
        p.id,
        u.name as reporter_name,
        u.phone as reporter_phone,
        p.image_s3_key,
        ST_X(p.location::geometry) as longitude,
        ST_Y(p.location::geometry) as latitude,
        p.status,
        p.block_id,
        p.address_notes,
        p.created_at
      FROM potholes p
      JOIN users u ON u.id = p.reporter_id
      WHERE 1=1
    `;
    const params: any[] = [];
    let pIdx = 1;

    if (status) {
      query += ` AND p.status = $${pIdx}::text::"ReportStatus"`;
      params.push(status);
      pIdx++;
    }

    // Role-Based Jurisdiction Filter
    if (jurisdiction.level === "mandal" && jurisdiction.mandal) {
      query += ` AND (p.block_id ILIKE $${pIdx} OR p.address_notes ILIKE $${pIdx})`;
      params.push(`%${jurisdiction.mandal}%`);
      pIdx++;
    } else if (jurisdiction.level === "district" && jurisdiction.district) {
      query += ` AND (p.block_id ILIKE $${pIdx} OR p.address_notes ILIKE $${pIdx})`;
      params.push(`%${jurisdiction.district}%`);
      pIdx++;
    } else {
      if (filterMandal) {
        query += ` AND (p.block_id ILIKE $${pIdx} OR p.address_notes ILIKE $${pIdx})`;
        params.push(`%${filterMandal}%`);
        pIdx++;
      } else if (filterDistrict) {
        query += ` AND (p.block_id ILIKE $${pIdx} OR p.address_notes ILIKE $${pIdx})`;
        params.push(`%${filterDistrict}%`);
        pIdx++;
      }
    }

    query += ` ORDER BY p.created_at DESC`;

    const reports: any[] = await prisma.$queryRawUnsafe(query, ...params);

    const enriched = await Promise.all(
      reports.map(async (r: any) => ({
        ...r,
        longitude: Number(r.longitude),
        latitude: Number(r.latitude),
        image_url: await generatePresignedDownloadUrl(r.image_s3_key).catch(() => null),
      }))
    );

    res.json({ reports: enriched, jurisdiction });
  } catch (err: any) {
    logger.error({ err }, "Admin reports error");
    return res.status(500).json({ error: "Failed to fetch reports" });
  }
});

const updateReportSchema = z.object({
  status: z.enum(["pending", "verified", "rejected", "fixed"]),
});

const uuidParam = z.string().uuid();

router.patch("/reports/:id", validate(updateReportSchema), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status } = req.body;
    const idResult = uuidParam.safeParse(req.params.id);
    if (!idResult.success) {
      res.status(400).json({ error: "Invalid report ID" });
      return;
    }
    const id = idResult.data;

    const result: any[] = await prisma.$queryRawUnsafe(`
      UPDATE potholes SET status = $1::text::"ReportStatus" WHERE id = $2::uuid RETURNING id, status
    `, status, id);

    if (result.length === 0) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    logger.info({ reportId: id, newStatus: status, adminId: req.user!.userId }, "Report status updated");
    res.json({ report: result[0] });
  } catch (err: any) {
    logger.error({ err }, "Update report error");
    return res.status(500).json({ error: "Failed to update report" });
  }
});

router.get("/map-clusters", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const clusters: any[] = await prisma.$queryRawUnsafe(`
      SELECT
        p.id,
        ST_X(p.location::geometry) as longitude,
        ST_Y(p.location::geometry) as latitude,
        p.status,
        p.block_id
      FROM potholes p
      WHERE p.status = 'verified'
    `);

    const features = clusters.map((c: any) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [Number(c.longitude), Number(c.latitude)],
      },
      properties: {
        id: c.id,
        status: c.status,
        block_id: c.block_id,
      },
    }));

    const geojson = {
      type: "FeatureCollection",
      features,
    };

    const blockDensity: any[] = await prisma.$queryRawUnsafe(`
      SELECT
        block_id,
        COUNT(*)::bigint as count,
        AVG(ST_X(location::geometry)) as avg_longitude,
        AVG(ST_Y(location::geometry)) as avg_latitude
      FROM potholes
      WHERE status = 'verified' AND block_id IS NOT NULL
      GROUP BY block_id
    `);

    res.json({
      potholes: geojson,
      blockDensity: blockDensity.map((b: any) => ({
        block_id: b.block_id,
        count: Number(b.count),
        avg_longitude: Number(b.avg_longitude),
        avg_latitude: Number(b.avg_latitude),
      })),
    });
  } catch (err: any) {
    logger.error({ err }, "Map clusters error");
    return res.status(500).json({ error: "Failed to fetch map data" });
  }
});

router.get("/tenders", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenders = await getTenders();
    res.json({ tenders });
  } catch (err: any) {
    logger.error({ err }, "Tenders error");
    return res.status(500).json({ error: "Failed to fetch tenders" });
  }
});

const updateTenderSchema = z.object({
  status: z.enum(["open", "assigned", "completed"]),
});

router.patch("/tenders/:id", validate(updateTenderSchema), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status } = req.body;
    const idResult = uuidParam.safeParse(req.params.id);
    if (!idResult.success) {
      return res.status(400).json({ error: "Invalid tender ID" });
    }
    const id = idResult.data;

    const tender = await prisma.tender.update({
      where: { id },
      data: { status },
    });

    logger.info({ tenderId: id, newStatus: status, adminId: req.user!.userId }, "Tender status updated");
    res.json({ tender });
  } catch (err: any) {
    logger.error({ err }, "Update tender error");
    return res.status(500).json({ error: "Failed to update tender" });
  }
});

// Tendering Dispatch Endpoint (Mandal Officer Action vs District Observer)
router.post(["/tenders/dispatch", "/tender-sync/trigger"], async (req: AuthenticatedRequest, res: Response) => {
  try {
    const jurisdiction = await getAdminJurisdiction(req.user!.userId);

    // Strict Rule: District Admin is supervisory / observer only
    if (jurisdiction.level === "district") {
      logger.warn(
        { adminId: req.user!.userId, district: jurisdiction.district },
        "District admin blocked from triggering tender dispatch"
      );
      return res.status(403).json({
        success: false,
        canDispatch: false,
        level: "district",
        district: jurisdiction.district,
        error: `Access Denied: District Officers have supervisory observer access only. As District Officer for ${jurisdiction.district}, you can monitor overall district metrics, but tenders must be dispatched by the respective Mandal Administrative Officer.`,
      });
    }

    // Mandal Officer or State Super Admin
    const targetMandal = jurisdiction.mandal || (req.body.mandal as string) || "Mangalagiri";
    const targetDistrict = jurisdiction.district || (req.body.district as string) || undefined;

    const tender = await dispatchTenderForMandal({
      mandal: targetMandal,
      district: targetDistrict,
      initiatedBy: req.user!.userId,
    });

    logger.info(
      { tender, adminId: req.user!.userId, role: jurisdiction.roleTitle },
      "Tender batch dispatched successfully"
    );

    res.json({
      success: true,
      message: `Tender batch successfully dispatched to contractor board for Mandal: ${targetMandal}`,
      tender,
      potholes_count: tender.pothole_count,
      tenders_count: 1,
      dispatched_by: jurisdiction.roleTitle,
    });
  } catch (err: any) {
    logger.error({ err }, "Tender dispatch error");
    return res.status(500).json({ error: err.message || "Failed to dispatch tender" });
  }
});

// District Supervisory Hierarchy Summary
router.get("/hierarchy-summary", async (req: AuthenticatedRequest, res: Response) => {
  try {
    const jurisdiction = await getAdminJurisdiction(req.user!.userId);

    const summaries: any[] = await prisma.$queryRawUnsafe(`
      SELECT
        COALESCE(block_id, 'Unassigned') as block_id,
        status,
        COUNT(*)::bigint as count
      FROM potholes
      GROUP BY block_id, status
      ORDER BY block_id ASC
    `);

    res.json({
      jurisdiction,
      summaries: summaries.map((s) => ({
        block_id: s.block_id,
        status: s.status,
        count: Number(s.count),
      })),
    });
  } catch (err: any) {
    logger.error({ err }, "Hierarchy summary error");
    return res.status(500).json({ error: "Failed to fetch hierarchy summary" });
  }
});

export default router;
