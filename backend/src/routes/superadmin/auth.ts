import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, signSuperAdminToken, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import { AuditService } from "../../services/AuditService";
import { logger } from "../../utils/logger";

const router = Router();

const loginSchema = z.object({
  email:    z.string().email(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(8),
});

// POST /api/superadmin/auth/login
router.post("/login", asyncHandler(async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });

  const { email, password } = parsed.data;
  const admin = await prisma.superAdmin.findUnique({ where: { email } });

  if (!admin || !admin.isActive) {
    logger.warn("SA login failed", { email, ip: req.ip });
    return res.status(401).json({ success: false, error: "Incorrect email or password. Please try again." });
  }

  const valid = await bcrypt.compare(password, admin.password);
  if (!valid) {
    logger.warn("SA login bad password", { email, ip: req.ip });
    return res.status(401).json({ success: false, error: "Incorrect email or password. Please try again." });
  }

  await prisma.superAdmin.update({ where: { id: admin.id }, data: { lastLogin: new Date() } });

  const token = signSuperAdminToken({ id: admin.id, email: admin.email, name: admin.name });

  await AuditService.log({
    superAdminId: admin.id,
    action:       "LOGIN",
    entityType:   "SuperAdmin",
    entityId:     admin.id,
    description:  "Super Admin login",
    ipAddress:    req.ip,
    userAgent:    req.headers["user-agent"],
  });

  logger.info("SA login success", { adminId: admin.id, email });

  return res.json({
    success: true,
    data: {
      token,
      admin: { id: admin.id, email: admin.email, name: admin.name, lastLogin: admin.lastLogin },
    },
  });
}));

// GET /api/superadmin/auth/me
router.get("/me", authenticateSuperAdmin, asyncHandler(async (req: AuthRequest, res: Response) => {
  const admin = await prisma.superAdmin.findUnique({
    where:  { id: req.superAdmin!.id },
    select: { id: true, email: true, name: true, isActive: true, lastLogin: true, createdAt: true, twoFactorEnabled: true },
  });
  if (!admin) return res.status(404).json({ success: false, error: "Not found" });
  return res.json({ success: true, data: admin });
}));

// POST /api/superadmin/auth/logout
router.post("/logout", authenticateSuperAdmin, asyncHandler(async (req: AuthRequest, res: Response) => {
  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "LOGOUT",
    entityType:   "SuperAdmin",
    entityId:     req.superAdmin!.id,
    description:  "Super Admin logout",
    ipAddress:    req.ip,
  });
  return res.json({ success: true, message: "Logged out" });
}));

// POST /api/superadmin/auth/change-password
router.post("/change-password", authenticateSuperAdmin, asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Validation failed" });

  const admin = await prisma.superAdmin.findUnique({ where: { id: req.superAdmin!.id } });
  if (!admin) return res.status(404).json({ success: false, error: "Not found" });

  const valid = await bcrypt.compare(parsed.data.currentPassword, admin.password);
  if (!valid) return res.status(400).json({ success: false, error: "Current password incorrect" });

  const hashed = await bcrypt.hash(parsed.data.newPassword, 12);
  await prisma.superAdmin.update({ where: { id: admin.id }, data: { password: hashed } });

  await AuditService.log({
    superAdminId: admin.id,
    action:       "CHANGE_PASSWORD",
    entityType:   "SuperAdmin",
    description:  "Password changed",
    ipAddress:    req.ip,
  });

  return res.json({ success: true, message: "Password updated" });
}));

export default router;
