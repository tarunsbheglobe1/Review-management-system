import { Router, Response } from "express";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";

const router = Router();
router.use(authenticateSuperAdmin);

// GET /api/superadmin/audit
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const page      = parseInt(String(req.query.page   || 1));
  const limit     = parseInt(String(req.query.limit  || 50));
  const type      = String(req.query.type  || "");
  const action    = String(req.query.action || "");
  const tenantId  = String(req.query.tenantId || "");
  const skip      = (page - 1) * limit;

  // SA-level audit logs
  const saWhere: any = {};
  if (action)   saWhere.action     = { contains: action };
  if (type)     saWhere.entityType = type;
  if (tenantId) saWhere.entityId   = tenantId;

  // Tenant-level audit logs
  const tenantWhere: any = {};
  if (action)   tenantWhere.action     = { contains: action };
  if (type)     tenantWhere.entityType = type;
  if (tenantId) tenantWhere.businessId = tenantId;

  const [saLogs, tenantLogs, saTotal, tenantTotal] = await Promise.all([
    prisma.superAdminAuditLog.findMany({
      where:   saWhere,
      skip,
      take:    limit,
      orderBy: { createdAt: "desc" },
      include: { superAdmin: { select: { name: true, email: true } } },
    }),
    prisma.auditLog.findMany({
      where:   tenantWhere,
      skip,
      take:    limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.superAdminAuditLog.count({ where: saWhere }),
    prisma.auditLog.count({ where: tenantWhere }),
  ]);

  const combined = [
    ...saLogs.map(l => ({ ...l, source: "superadmin" as const })),
    ...tenantLogs.map(l => ({ ...l, source: "tenant" as const })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
   .slice(0, limit);

  const total = saTotal + tenantTotal;

  return res.json({
    success: true,
    data: { logs: combined, total, page, limit, pages: Math.ceil(total / limit) },
  });
}));

export default router;
