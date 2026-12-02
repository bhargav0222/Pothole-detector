import prisma from "../config/database";

const THRESHOLD = parseInt(process.env.POTHOLE_TENDER_THRESHOLD || "5", 10);
const COST_PER_POTHOLE = 150.0;

export async function checkAndGenerateTender(blockId: string): Promise<boolean> {
  const result: any[] = await prisma.$queryRawUnsafe(`
    SELECT COUNT(*)::bigint as count
    FROM potholes
    WHERE block_id = $1
      AND status = 'verified'
  `, blockId);

  const count = Number(result[0]?.count || 0);

  if (count >= THRESHOLD) {
    const existingTender = await prisma.tender.findFirst({
      where: { block_id: blockId, status: { in: ["open", "assigned"] } },
    });

    if (!existingTender) {
      await prisma.tender.create({
        data: {
          block_id: blockId,
          pothole_count: count,
          estimated_cost: count * COST_PER_POTHOLE,
        },
      });
      return true;
    }
  }
  return false;
}

export async function getTenders() {
  return prisma.tender.findMany({
    orderBy: { generated_at: "desc" },
  });
}

export async function dispatchTenderForMandal(params: {
  mandal: string;
  district?: string;
  initiatedBy: string;
}): Promise<{
  tenderId: string;
  block_id: string;
  pothole_count: number;
  estimated_cost: number;
}> {
  const blockId = params.district ? `${params.district}_${params.mandal}` : params.mandal;

  // Count verified potholes in this block/mandal
  const result: any[] = await prisma.$queryRawUnsafe(`
    SELECT COUNT(*)::bigint as count
    FROM potholes
    WHERE (block_id = $1 OR block_id ILIKE $2 OR address_notes ILIKE $2)
      AND status = 'verified'
  `, blockId, `%${params.mandal}%`);

  let count = Number(result[0]?.count || 0);
  if (count === 0) {
    // If not tagged with mandal, fallback to verified count in system
    const unassigned: any[] = await prisma.$queryRawUnsafe(`
      SELECT COUNT(*)::bigint as count
      FROM potholes
      WHERE status = 'verified'
    `);
    count = Math.max(1, Number(unassigned[0]?.count || 0));
  }

  const estimatedCost = count * 15000; // Standard INR estimated tender cost

  const tender = await prisma.tender.create({
    data: {
      block_id: blockId,
      pothole_count: count,
      estimated_cost: estimatedCost,
      status: "open",
    },
  });

  return {
    tenderId: tender.id,
    block_id: tender.block_id,
    pothole_count: count,
    estimated_cost: estimatedCost,
  };
}
