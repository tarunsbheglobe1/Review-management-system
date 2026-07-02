import { Router, Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import { AuditService } from "../../services/AuditService";

const router = Router();
router.use(authenticateSuperAdmin);

const createSchema = z.object({
  name:     z.string().min(2),
  email:    z.string().email(),
  password: z.string().min(8),
});

const updateSchema = z.object({
  name:     z.string().min(2).optional(),
  email:    z.string().email().optional(),
  isActive: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8),
});

const changeOwnPasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(8),
});

// GET /api/superadmin/admins — list all SA accounts
router.get("/", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const admins = await prisma.superAdmin.findMany({
    select: { id: true, name: true, email: true, isActive: true, lastLogin: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return res.json({ success: true, data: admins });
}));

// POST /api/superadmin/admins — create new SA account
router.post("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });

  const existing = await prisma.superAdmin.findUnique({ where: { email: parsed.data.email } });
  if (existing) return res.status(409).json({ success: false, error: "Email already in use" });

  const hashed = await bcrypt.hash(parsed.data.password, 12);
  const admin = await prisma.superAdmin.create({
    data: { name: parsed.data.name, email: parsed.data.email, password: hashed, isActive: true },
    select: { id: true, name: true, email: true, isActive: true, createdAt: true },
  });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "CREATE_ADMIN",
    entityType:   "SuperAdmin",
    entityId:     admin.id,
    description:  `Created Super Admin account: ${admin.email}`,
    ...AuditService.fromRequest(req),
  });

  return res.status(201).json({ success: true, data: admin });
}));

// PUT /api/superadmin/admins/:id — update name/email/status
router.put("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Validation failed" });

  const target = await prisma.superAdmin.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ success: false, error: "Admin not found" });

  // Prevent deactivating self
  if (req.params.id === req.superAdmin!.id && parsed.data.isActive === false) {
    return res.status(400).json({ success: false, error: "Cannot deactivate your own account" });
  }

  const updated = await prisma.superAdmin.update({
    where:  { id: req.params.id },
    data:   parsed.data,
    select: { id: true, name: true, email: true, isActive: true, lastLogin: true, createdAt: true },
  });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "UPDATE_ADMIN",
    entityType:   "SuperAdmin",
    entityId:     updated.id,
    description:  `Updated Super Admin account: ${updated.email}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: updated });
}));

// POST /api/superadmin/admins/:id/reset-password — SA resets another SA's password
router.post("/:id/reset-password", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Password must be at least 8 characters" });

  const target = await prisma.superAdmin.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ success: false, error: "Admin not found" });

  const hashed = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.superAdmin.update({ where: { id: req.params.id }, data: { password: hashed } });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "RESET_ADMIN_PASSWORD",
    entityType:   "SuperAdmin",
    entityId:     target.id,
    description:  `Reset password for Super Admin: ${target.email}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Password reset successfully" });
}));

// POST /api/superadmin/admins/change-my-password — change own password (requires current)
router.post("/change-my-password", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = changeOwnPasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Validation failed" });

  const admin = await prisma.superAdmin.findUnique({ where: { id: req.superAdmin!.id } });
  if (!admin) return res.status(404).json({ success: false, error: "Not found" });

  const valid = await bcrypt.compare(parsed.data.currentPassword, admin.password);
  if (!valid) return res.status(400).json({ success: false, error: "Current password is incorrect" });

  const hashed = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.superAdmin.update({ where: { id: admin.id }, data: { password: hashed } });

  await AuditService.log({
    superAdminId: admin.id,
    action:       "CHANGE_PASSWORD",
    entityType:   "SuperAdmin",
    entityId:     admin.id,
    description:  "Super Admin changed own password",
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Password changed successfully" });
}));

// DELETE /api/superadmin/admins/:id
router.delete("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  if (req.params.id === req.superAdmin!.id) {
    return res.status(400).json({ success: false, error: "Cannot delete your own account" });
  }

  const target = await prisma.superAdmin.findUnique({ where: { id: req.params.id } });
  if (!target) return res.status(404).json({ success: false, error: "Admin not found" });

  await prisma.superAdmin.delete({ where: { id: req.params.id } });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "DELETE_ADMIN",
    entityType:   "SuperAdmin",
    entityId:     req.params.id,
    description:  `Deleted Super Admin account: ${target.email}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Admin account deleted" });
}));

export default router;
