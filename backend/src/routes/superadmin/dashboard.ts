import { Router, Response } from "express";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import { RANGE_LABELS, RangeKey, isRangeKey, resolveRange } from "../../utils/dateRange";

const router = Router();
router.use(authenticateSuperAdmin);

// GET /api/superadmin/dashboard?range=7d|15d|thisMonth|lastMonth|thisYear|lastYear
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const now = new Date();
  const rangeKey: RangeKey = isRangeKey(req.query.range) ? req.query.range : "7d";
  const { start, end } = resolveRange(rangeKey, now);
  const dateWindow = { gte: start, lt: end };

  const [
    totalTenants, activeTenants, trialTenants, suspendedTenants,
    expiredTenants, newTenantsInRange, totalUsers, newUsersInRange,
    totalGoogleReviews, totalBookingReviews, totalExpediaReviews, totalAgodaReviews, totalTripadvisorReviews,
    googleReviewsInRange, bookingReviewsInRange, expediaReviewsInRange, agodaReviewsInRange, tripadvisorReviewsInRange,
    totalAiReplies, totalGoogleReplies, totalBookingReplies, totalExpediaReplies, totalAgodaReplies, totalTripadvisorReplies,
    googleRepliesInRange, bookingRepliesInRange, expediaRepliesInRange, agodaRepliesInRange, tripadvisorRepliesInRange,
    revenueTotalResult, revenueInRangeResult, recentTenants, recentLogins,
  ] = await Promise.all([
    prisma.business.count({ where: { deletedAt: null } }),
    prisma.business.count({ where: { deletedAt: null, status: "active" } }),
    prisma.business.count({ where: { deletedAt: null, status: "trial" } }),
    prisma.business.count({ where: { deletedAt: null, status: "suspended" } }),
    prisma.business.count({ where: { deletedAt: null, status: "expired" } }),
    prisma.business.count({ where: { deletedAt: null, createdAt: dateWindow } }),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { createdAt: dateWindow } }),
    // Every connected review channel is counted here — Google, Booking.com,
    // Expedia, Agoda, TripAdvisor — any future OTA the same way, so this
    // never silently goes stale the way the Google-only version did.
    prisma.review.count(),
    prisma.bookingComReview.count(),
    prisma.expediaReview.count(),
    prisma.agodaReview.count(),
    prisma.tripAdvisorReview.count(),
    prisma.review.count({ where: { createdAt: dateWindow } }),
    prisma.bookingComReview.count({ where: { createdTimestamp: dateWindow } }),
    prisma.expediaReview.count({ where: { submittedAt: dateWindow } }),
    prisma.agodaReview.count({ where: { submittedAt: dateWindow } }),
    prisma.tripAdvisorReview.count({ where: { submittedAt: dateWindow } }),
    prisma.aiReplyHistory.count(),
    prisma.reviewReply.count(),
    prisma.bookingComReview.count({ where: { isReplied: true } }),
    prisma.expediaReview.count({ where: { isReplied: true } }),
    prisma.agodaReview.count({ where: { isReplied: true } }),
    prisma.tripAdvisorReview.count({ where: { isReplied: true } }),
    prisma.reviewReply.count({ where: { createdAt: dateWindow } }),
    prisma.bookingComReview.count({ where: { replyTimestamp: dateWindow } }),
    prisma.expediaReview.count({ where: { replyTimestamp: dateWindow } }),
    prisma.agodaReview.count({ where: { replyTimestamp: dateWindow } }),
    prisma.tripAdvisorReview.count({ where: { replyTimestamp: dateWindow } }),
    prisma.invoice.aggregate({ where: { status: "paid" }, _sum: { amount: true } }),
    prisma.invoice.aggregate({ where: { status: "paid", paidAt: dateWindow }, _sum: { amount: true } }),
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

  const totalReviews = totalGoogleReviews + totalBookingReviews + totalExpediaReviews + totalAgodaReviews + totalTripadvisorReviews;
  const reviewsInRange = googleReviewsInRange + bookingReviewsInRange + expediaReviewsInRange + agodaReviewsInRange + tripadvisorReviewsInRange;
  const totalReplies = totalGoogleReplies + totalBookingReplies + totalExpediaReplies + totalAgodaReplies + totalTripadvisorReplies;
  const repliesInRange = googleRepliesInRange + bookingRepliesInRange + expediaRepliesInRange + agodaRepliesInRange + tripadvisorRepliesInRange;

  // System health checks
  let dbStatus = "healthy";
  try { await prisma.$queryRaw`SELECT 1`; } catch { dbStatus = "unhealthy"; }

  return res.json({
    success: true,
    data: {
      range: { key: rangeKey, label: RANGE_LABELS[rangeKey], start: start.toISOString(), end: end.toISOString() },
      tenants: {
        total: totalTenants, active: activeTenants, trial: trialTenants,
        suspended: suspendedTenants, expired: expiredTenants, newInRange: newTenantsInRange,
      },
      users: { total: totalUsers, newInRange: newUsersInRange },
      reviews: {
        total: totalReviews,
        inRange: reviewsInRange,
        channels: {
          google:      { total: totalGoogleReviews, inRange: googleReviewsInRange },
          booking:     { total: totalBookingReviews, inRange: bookingReviewsInRange },
          expedia:     { total: totalExpediaReviews, inRange: expediaReviewsInRange },
          agoda:       { total: totalAgodaReviews, inRange: agodaReviewsInRange },
          tripadvisor: { total: totalTripadvisorReviews, inRange: tripadvisorReviewsInRange },
        },
      },
      ai: { totalReplies: totalAiReplies },
      replies: {
        total: totalReplies,
        inRange: repliesInRange,
        channels: {
          google:      { total: totalGoogleReplies, inRange: googleRepliesInRange },
          booking:     { total: totalBookingReplies, inRange: bookingRepliesInRange },
          expedia:     { total: totalExpediaReplies, inRange: expediaRepliesInRange },
          agoda:       { total: totalAgodaReplies, inRange: agodaRepliesInRange },
          tripadvisor: { total: totalTripadvisorReplies, inRange: tripadvisorRepliesInRange },
        },
      },
      revenue: { total: revenueTotalResult._sum.amount ?? 0, inRange: revenueInRangeResult._sum.amount ?? 0 },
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
