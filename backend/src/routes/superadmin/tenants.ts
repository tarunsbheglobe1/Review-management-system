import { Router, Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, signUserToken, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import { TenantService } from "../../services/TenantService";
import { AuditService } from "../../services/AuditService";

const router = Router();
router.use(authenticateSuperAdmin);

const createSchema = z.object({
  companyName:     z.string().min(2),
  ownerName:       z.string().min(2),
  email:           z.string().email(),
  password:        z.string().min(8).optional(),
  phone:           z.string().optional(),
  gstNumber:       z.string().optional(),
  country:         z.string().optional(),
  state:           z.string().optional(),
  city:            z.string().optional(),
  address:         z.string().optional(),
  website:         z.string().optional(),
  logoUrl:         z.string().optional(),
  timezone:        z.string().optional(),
  currency:        z.string().optional(),
  language:        z.string().optional(),
  plan:            z.string().optional(),
  trialDays:       z.number().optional(),
  modules:         z.array(z.string()).optional(),
  maxHotels:       z.number().optional(),
  maxUsers:        z.number().optional(),
  maxRooms:        z.number().optional(),
  maxBookings:     z.number().optional(),
  storageLimit:    z.number().optional(),
  apiCallsLimit:   z.number().optional(),
  smsCredits:      z.number().optional(),
  emailLimit:      z.number().optional(),
  whatsappCredits: z.number().optional(),
  maxAiTokens:     z.number().optional(),
  apis:            z.array(z.object({ provider: z.string(), isEnabled: z.boolean(), credentials: z.record(z.string()).optional() })).optional(),
});

// GET /api/superadmin/tenants
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const page   = parseInt(String(req.query.page  || 1));
  const limit  = parseInt(String(req.query.limit || 20));
  const search = String(req.query.search || "");
  const status = String(req.query.status || "");
  const skip   = (page - 1) * limit;

  const where: any = { deletedAt: null };
  if (search) where.OR = [
    { name: { contains: search } },
    { email: { contains: search } },
    { slug: { contains: search } },
  ];
  if (status) where.status = status;

  const [total, tenants] = await Promise.all([
    prisma.business.count({ where }),
    prisma.business.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        owner:         { select: { id: true, name: true, email: true, lastLogin: true } },
        subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } },
        modules:       { where: { isEnabled: true }, select: { module: true } },
        _count:        { select: { tenantUsers: true, reviews: true } },
      },
    }),
  ]);

  return res.json({
    success: true,
    data: tenants,
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  });
}));

// POST /api/superadmin/tenants
router.post("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });

  // Check email not already used
  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) return res.status(409).json({ success: false, error: "Email already registered" });

  const { business, owner, password } = await TenantService.createTenant(parsed.data);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "CREATE_TENANT",
    entityType:   "Business",
    entityId:     business.id,
    description:  `Created tenant: ${business.name}`,
    newValues:    { name: business.name, email: owner.email },
    ...AuditService.fromRequest(req),
  });

  return res.status(201).json({
    success: true,
    data: { business, owner: { id: owner.id, email: owner.email, name: owner.name }, generatedPassword: password },
    message: `Tenant "${business.name}" created successfully`,
  });
}));

// GET /api/superadmin/tenants/:id
router.get("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({
    where: { id: req.params.id, deletedAt: null },
    include: {
      owner:         { select: { id: true, name: true, email: true, lastLogin: true, isActive: true } },
      tenantUsers:   { where: { isActive: true }, select: { id: true, name: true, email: true, role: true, lastLogin: true } },
      subscriptions: { include: { plan: true }, orderBy: { createdAt: "desc" }, take: 1 },
      modules:       true,
      apiConfigs:    { select: { provider: true, isEnabled: true, environment: true, healthStatus: true, lastSyncAt: true, errorCount: true } },
      _count:        { select: { reviews: true, tenantUsers: true, syncLogs: true, aiReplies: true } },
    },
  });

  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const stats = await TenantService.getTenantStats(req.params.id);

  return res.json({ success: true, data: { ...tenant, stats } });
}));

// PUT /api/superadmin/tenants/:id
router.put("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const {
    name, email, phone, website, address, country, state, city, gstNumber,
    logoUrl, timezone, currency, language, brandColor, theme, plan, status,
    trialEndsAt, expiresAt,
  } = req.body as Record<string, string>;

  const updated = await prisma.business.update({
    where: { id: req.params.id },
    data: {
      ...(name        && { name }),
      ...(email       && { email }),
      ...(phone       && { phone }),
      ...(website     && { website }),
      ...(address     && { address }),
      ...(country     && { country }),
      ...(state       && { state }),
      ...(city        && { city }),
      ...(gstNumber   && { gstNumber }),
      ...(logoUrl     && { logoUrl }),
      ...(timezone    && { timezone }),
      ...(currency    && { currency }),
      ...(language    && { language }),
      ...(brandColor  && { brandColor }),
      ...(theme       && { theme }),
      ...(plan        && { plan }),
      ...(status      && { status }),
      ...(trialEndsAt && { trialEndsAt: new Date(trialEndsAt) }),
      ...(expiresAt   && { expiresAt:   new Date(expiresAt) }),
    },
  });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "UPDATE_TENANT",
    entityType:   "Business",
    entityId:     tenant.id,
    description:  `Updated tenant: ${tenant.name}`,
    oldValues:    tenant,
    newValues:    req.body,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: updated });
}));

// DELETE /api/superadmin/tenants/:id
router.delete("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  await prisma.business.update({
    where: { id: req.params.id },
    data:  { deletedAt: new Date(), isActive: false, status: "deleted" },
  });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "DELETE_TENANT",
    entityType:   "Business",
    entityId:     tenant.id,
    description:  `Deleted tenant: ${tenant.name}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Tenant deleted" });
}));

// POST /api/superadmin/tenants/:id/suspend
router.post("/:id/suspend", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  await TenantService.suspendTenant(req.params.id, req.body.reason);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "SUSPEND_TENANT",
    entityType:   "Business",
    entityId:     tenant.id,
    description:  `Suspended tenant: ${tenant.name}. Reason: ${req.body.reason || ""}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Tenant suspended" });
}));

// POST /api/superadmin/tenants/:id/activate
router.post("/:id/activate", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  await TenantService.activateTenant(req.params.id);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "ACTIVATE_TENANT",
    entityType:   "Business",
    entityId:     tenant.id,
    description:  `Activated tenant: ${tenant.name}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Tenant activated" });
}));

// POST /api/superadmin/tenants/:id/impersonate
router.post("/:id/impersonate", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({
    where: { id: req.params.id, deletedAt: null },
    include: { owner: true },
  });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const token = signUserToken({
    id:         tenant.owner.id,
    email:      tenant.owner.email,
    name:       tenant.owner.name,
    role:       tenant.owner.role,
    businessId: tenant.id,
  });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "IMPERSONATE_TENANT",
    entityType:   "Business",
    entityId:     tenant.id,
    description:  `Impersonating tenant: ${tenant.name} as ${tenant.owner.email}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({
    success: true,
    data: {
      token,
      user: { id: tenant.owner.id, email: tenant.owner.email, name: tenant.owner.name, role: tenant.owner.role },
      business: { id: tenant.id, name: tenant.name },
    },
    message: `Impersonating ${tenant.owner.email} — this token expires in 7 days`,
  });
}));

// PUT /api/superadmin/tenants/:id/limits
router.put("/:id/limits", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  await TenantService.updateLimits(req.params.id, req.body);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "UPDATE_LIMITS",
    entityType:   "Business",
    entityId:     tenant.id,
    description:  `Updated limits for: ${tenant.name}`,
    newValues:    req.body,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Limits updated" });
}));

// PUT /api/superadmin/tenants/:id/modules
router.put("/:id/modules", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({ where: { id: req.params.id, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const modules = req.body.modules as Array<{ module: string; isEnabled: boolean }>;
  if (!Array.isArray(modules)) return res.status(400).json({ success: false, error: "modules must be an array" });

  await TenantService.updateModules(req.params.id, modules);

  return res.json({ success: true, message: "Modules updated" });
}));

// POST /api/superadmin/tenants/:id/reset-password
router.post("/:id/reset-password", asyncHandler(async (req: AuthRequest, res: Response) => {
  const tenant = await prisma.business.findFirst({
    where:   { id: req.params.id, deletedAt: null },
    include: { owner: true },
  });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const newPassword = TenantService.generateSecurePassword();
  const hashed      = await bcrypt.hash(newPassword, 12);

  await prisma.user.update({ where: { id: tenant.owner.id }, data: { password: hashed } });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "RESET_PASSWORD",
    entityType:   "User",
    entityId:     tenant.owner.id,
    description:  `Reset password for owner of: ${tenant.name}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({
    success: true,
    data:    { newPassword, ownerEmail: tenant.owner.email },
    message: "Password reset — share securely with the tenant owner",
  });
}));

// GET /api/superadmin/tenants/:id/users
router.get("/:id/users", asyncHandler(async (req: AuthRequest, res: Response) => {
  const users = await prisma.user.findMany({
    where: { businessId: req.params.id },
    select: { id: true, name: true, email: true, role: true, isActive: true, lastLogin: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return res.json({ success: true, data: users });
}));

// GET /api/superadmin/tenants/:id/audit
router.get("/:id/audit", asyncHandler(async (req: AuthRequest, res: Response) => {
  const logs = await prisma.auditLog.findMany({
    where:   { businessId: req.params.id },
    orderBy: { createdAt: "desc" },
    take:    100,
  });
  return res.json({ success: true, data: logs });
}));

export default router;
