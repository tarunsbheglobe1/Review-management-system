import { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { PropertyService } from "../services/PropertyService";
import { prisma } from "../lib/prisma";

const router = Router();
router.use(authenticate);

// GET /api/properties — view only. Properties are added/edited/removed by the
// Super Admin (see /api/superadmin/tenants/:id/properties); tenant admins can
// only view and switch which one is active.
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId = req.businessId!;
  const props = await PropertyService.getAll(bId);
  let activeId = await PropertyService.getActiveId(bId);
  // A previously-active property may have since been deleted by the Super
  // Admin (or, before per-tenant properties existed, this pointed at a
  // placeholder id that was never a real property) — don't surface a
  // dangling reference to the frontend.
  if (activeId && !props.some(p => p.id === activeId)) activeId = null;
  if (!activeId && props.length > 0) activeId = props[0].id;

  // Until the Super Admin sets up a property, fall back to the tenant's own
  // business name so the navbar always has *something* to show — for a
  // single-property tenant "hotel name" and "property name" are the same
  // thing in the Operator Profile (Settings > Business).
  const business = await prisma.business.findUnique({ where: { id: bId }, select: { name: true } });

  return res.json({ success: true, data: { properties: props, activeId, businessName: business?.name ?? null } });
}));

// POST /api/properties/:id/activate
router.post("/:id/activate", asyncHandler(async (req: AuthRequest, res: Response) => {
  const bId  = req.businessId!;
  const props = await PropertyService.getAll(bId);
  const prop  = props.find(p => p.id === req.params.id);
  if (!prop) return res.status(404).json({ success: false, error: "Property not found" });
  await PropertyService.setActiveId(bId, prop.id);
  return res.json({ success: true, data: { activeId: prop.id } });
}));

export default router;
