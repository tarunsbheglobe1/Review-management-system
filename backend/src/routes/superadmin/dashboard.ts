import { Router, Response } from "express";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";

const router = Router();
router.use(authenticateSuperAdmin);

// GET /api/superadmin/dashboard
router.get("/", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [
    totalTenants, activeTenants, trialTenants, suspendedTenants,
    expiredTenants, totalUsers,
    totalGoogleReviews, totalBookingReviews, totalExpediaReviews,
    googleReviewsThisMonth, bookingReviewsThisMonth, expediaReviewsThisMonth,
    totalAiReplies, totalGoogleReplies, totalBookingReplies, totalExpediaReplies,
    revenueResult, recentTenants, recentLogins,
  ] = await Promise.all([
    prisma.business.count({ where: { deletedAt: null } }),
    prisma.business.count({ where: { deletedAt: null, status: "active" } }),
    prisma.business.count({ where: { deletedAt: null, status: "trial" } }),
    prisma.business.count({ where: { deletedAt: null, status: "suspended" } }),
    prisma.business.count({ where: { deletedAt: null, status: "expired" } }),
    prisma.user.count({ where: { isActive: true } }),
    // Every connected review channel is counted here — Google, Booking.com,
    // and Expedia today, any future OTA the same way — so this never
    // silently goes stale the way the Google-only version did.
    prisma.review.count(),
    prisma.bookingComReview.count(),
    prisma.expediaReview.count(),
    prisma.review.count({ where: { createdAt: { gte: monthStart } } }),
    prisma.bookingComReview.count({ where: { createdTimestamp: { gte: monthStart } } }),
    prisma.expediaReview.count({ where: { submittedAt: { gte: monthStart } } }),
    prisma.aiReplyHistory.count(),
    prisma.reviewReply.count(),
    prisma.bookingComReview.count({ where: { isReplied: true } }),
    prisma.expediaReview.count({ where: { isReplied: true } }),
    prisma.invoice.aggregate({ where: { status: "paid" }, _sum: { amount: true } }),
    prisma.business.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, name: true, status: true, plan: true, createdAt: true, email: true, country: true },
    }),
    prisma.user.findMany({
      where: { lastLogin: { not: null } },
      orderBy: { lastLogin: "desc" },
      take: 10,
      select: { id: true, name: true, email: true, lastLogin: true, businessId: true, role: true },
    }),
  ]);

  const totalReviews = totalGoogleReviews + totalBookingReviews + totalExpediaReviews;
  const reviewsThisMonth = googleReviewsThisMonth + bookingReviewsThisMonth + expediaReviewsThisMonth;

  // System health checks
  let dbStatus = "healthy";
  try { await prisma.$queryRaw`SELECT 1`; } catch { dbStatus = "unhealthy"; }

  return res.json({
    success: true,
    data: {
      tenants: { total: totalTenants, active: activeTenants, trial: trialTenants, suspended: suspendedTenants, expired: expiredTenants },
      users:   { total: totalUsers },
      reviews: {
        total: totalReviews,
        thisMonth: reviewsThisMonth,
        channels: {
          google:  { total: totalGoogleReviews, thisMonth: googleReviewsThisMonth },
          booking: { total: totalBookingReviews, thisMonth: bookingReviewsThisMonth },
          expedia: { total: totalExpediaReviews, thisMonth: expediaReviewsThisMonth },
        },
      },
      ai: { totalReplies: totalAiReplies },
      replies: {
        total: totalGoogleReplies + totalBookingReplies + totalExpediaReplies,
        channels: { google: totalGoogleReplies, booking: totalBookingReplies, expedia: totalExpediaReplies },
      },
      revenue: { total: revenueResult._sum.amount ?? 0 },
      system:  { dbStatus, timestamp: now.toISOString() },
      recentTenants,
      recentLogins,
    },
  });
}));

// GET /api/superadmin/dashboard/activity
router.get("/activity", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const logs = await prisma.superAdminAuditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { superAdmin: { select: { name: true, email: true } } },
  });
  return res.json({ success: true, data: logs });
}));

// GET /api/superadmin/dashboard/system-health
router.get("/system-health", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const checks: Record<string, { status: string; latencyMs?: number }> = {};

  // Database
  const dbStart = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = { status: "healthy", latencyMs: Date.now() - dbStart };
  } catch {
    checks.database = { status: "unhealthy" };
  }

  return res.json({
    success: true,
    data: {
      overall: Object.values(checks).every(c => c.status === "healthy") ? "healthy" : "degraded",
      checks,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      timestamp: new Date().toISOString(),
    },
  });
}));

export default router;
