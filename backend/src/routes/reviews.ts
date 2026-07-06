import { Router, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { GoogleService } from "../services/GoogleService";
import { logger } from "../utils/logger";
import { normalizeString } from "../utils/params";

const router = Router();
router.use(authenticate, requireTenant);

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/reviews
// ─────────────────────────────────────────────────────────────────────────────

router.get(
  "/",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const page = normalizeString(req.query.page) ?? "1";
    const limit = normalizeString(req.query.limit) ?? "12";
    const search = normalizeString(req.query.search);
    const rating = normalizeString(req.query.rating);
    const sentiment = normalizeString(req.query.sentiment);
    const hasReply = normalizeString(req.query.hasReply);
    const sortBy = normalizeString(req.query.sortBy) ?? "publishedAt";
    const sortOrder = normalizeString(req.query.sortOrder) ?? "desc";

    const pageNum  = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));
    const skip     = (pageNum - 1) * limitNum;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    // Build Prisma where clause
    const where: any = { businessId };

    if (search) {
      where.OR = [
        { reviewerName: { contains: search } },
        { text:         { contains: search } },
      ];
    }
    if (rating && rating !== "all") {
      where.rating = parseInt(rating);
    }
    if (sentiment && sentiment !== "all") {
      where.sentiment = sentiment.toUpperCase();
    }
    if (hasReply === "true") {
      where.reply = { isNot: null };
    } else if (hasReply === "false") {
      where.reply = { is: null };
    }

    // Order
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allowedSort: Record<string, any> = {
      publishedAt: { publishedAt: sortOrder },
      rating:      { rating:      sortOrder },
      createdAt:   { createdAt:   sortOrder },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const orderBy: any = allowedSort[sortBy] ?? { publishedAt: "desc" };

    const [reviews, total] = await Promise.all([
      prisma.review.findMany({
        where,
        orderBy,
        skip,
        take: limitNum,
        include: { reply: true },
      }),
      prisma.review.count({ where }),
    ]);

    // AiReplyHistory.reviewId is polymorphic (also used by Booking.com/Expedia
    // reviews) — no Prisma relation exists for it, so it's joined manually here.
    const aiReplies = reviews.length
      ? await prisma.aiReplyHistory.findMany({
          where: { channel: "google", reviewId: { in: reviews.map((r) => r.id) } },
          orderBy: { createdAt: "desc" },
        })
      : [];
    const aiRepliesByReviewId = new Map<string, typeof aiReplies>();
    for (const ai of aiReplies) {
      const list = aiRepliesByReviewId.get(ai.reviewId) ?? [];
      if (list.length < 1) list.push(ai); // only the latest is needed, mirrors the old `take: 1`
      aiRepliesByReviewId.set(ai.reviewId, list);
    }

    // Mark fetched reviews as seen
    const newIds = reviews.filter((r: any) => r.isNew).map((r: any) => r.id);
    if (newIds.length > 0) {
      await prisma.review.updateMany({
        where: { id: { in: newIds }, businessId },
        data:  { isNew: false },
      });
    }

    return res.json({
      success: true,
      data: {
        reviews: reviews.map((r: any) => ({
          ...r,
          keywords: safeParseJson(r.keywords, []),
          aiReplies: aiRepliesByReviewId.get(r.id) ?? [],
        })),
        total,
        page:       pageNum,
        limit:      limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/reviews/export  (must be BEFORE /:id)
// ─────────────────────────────────────────────────────────────────────────────

router.get(
  "/export",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const format = typeof req.query.format === "string" ? req.query.format : "csv";

    const reviews = await prisma.review.findMany({
      where:   { businessId },
      orderBy: { publishedAt: "desc" },
      include: { reply: true },
    });

    if (format === "csv") {
      const header = "ID,Reviewer,Rating,Text,Date,Sentiment,Has Reply,Reply Text";
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = (reviews as any[]).map((r: any) => {
        const safe = (s: string) => `"${s.replace(/"/g, '""')}"`;
        return [
          r.id,
          safe(r.reviewerName),
          r.rating,
          safe(r.text),
          r.publishedAt.toISOString(),
          r.sentiment,
          r.reply ? "Yes" : "No",
          r.reply ? safe(r.reply.text) : "",
        ].join(",");
      });

      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=reviews-${Date.now()}.csv`);
      return res.send([header, ...rows].join("\n"));
    }

    return res.status(400).json({ success: false, error: "Unsupported format. Use csv." });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/reviews/:id
// ─────────────────────────────────────────────────────────────────────────────

router.get(
  "/:id",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const id = normalizeString(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, error: "Invalid review id" });
    }

    const review = await prisma.review.findFirst({
      where:   { id, businessId },
      include: { reply: true },
    });

    if (!review) {
      return res.status(404).json({ success: false, error: "Review not found" });
    }

    const aiReplies = await prisma.aiReplyHistory.findMany({
      where: { channel: "google", reviewId: review.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    return res.json({
      success: true,
      data: { ...review, aiReplies, keywords: safeParseJson(review.keywords, []) },
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/reviews/sync  — trigger a manual Google sync for this tenant
// ─────────────────────────────────────────────────────────────────────────────

router.post(
  "/sync",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const syncLog = await prisma.syncLog.create({
      data: {
        businessId,
        status:      "IN_PROGRESS",
        triggeredBy: "manual",
      },
    });

    const start = Date.now();

    try {
      const result   = await GoogleService.syncReviews(businessId);
      const duration = (Date.now() - start) / 1000;

      const updated = await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status:         result.totalSynced > 0 || !result.error ? "SUCCESS" : "FAILED",
          reviewsSynced:  result.totalSynced,
          newReviews:     result.newReviews,
          updatedReviews: result.updatedReviews,
          completedAt:    new Date(),
          duration,
          errors:         result.error ? JSON.stringify([result.error]) : null,
        },
      });

      logger.info("Manual sync completed", {
        syncId:     syncLog.id,
        businessId,
        source:     result.source,
        newReviews: result.newReviews,
        total:      result.totalSynced,
      });

      return res.json({
        success: true,
        data:    updated,
        message: result.error
          ? result.error
          : `Synced ${result.totalSynced} reviews (${result.newReviews} new) via ${result.source === "business_profile" ? "Google Business Profile" : "Google Places API"}.`,
        syncResult: result,
      });
    } catch (err) {
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status:      "FAILED",
          completedAt: new Date(),
          errors:      JSON.stringify([String(err)]),
        },
      });
      throw err;
    }
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/reviews/:id/reply
// ─────────────────────────────────────────────────────────────────────────────

const replySchema = z.object({
  text:          z.string().min(1, "Reply text required").max(4000),
  isAiGenerated: z.boolean().optional().default(false),
  postedToGoogle: z.boolean().optional().default(false),
});

router.post(
  "/:id/reply",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const parsed = replySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
    }

    const reviewId = normalizeString(req.params.id);
    if (!reviewId) {
      return res.status(400).json({ success: false, error: "Invalid review id" });
    }

    const review = await prisma.review.findFirst({ where: { id: reviewId, businessId } });
    if (!review) {
      return res.status(404).json({ success: false, error: "Review not found" });
    }

    // Upsert so editing an existing reply also works
    let reply = await prisma.reviewReply.upsert({
      where:  { reviewId },
      create: {
        reviewId,
        text:           parsed.data.text,
        isAiGenerated:  parsed.data.isAiGenerated,
        postedToGoogle: false,
        postedAt:       null,
      },
      update: {
        text:          parsed.data.text,
        isAiGenerated: parsed.data.isAiGenerated,
        updatedAt:     new Date(),
      },
    });

    // Try to post to Google Business Profile if this is not a Places API review
    let postedToGoogle = false;
    let googlePostError: string | null = null;
    const isPlacesReview = review.googleReviewId?.startsWith("places_");

    if (!isPlacesReview && review.googleReviewId) {
      try {
        const creds       = await GoogleService.getCredentials(businessId);
        const accessToken = await GoogleService.getValidAccessToken(businessId);
        const isPlaceholder = (v: string | null | undefined) => !v || v.includes("your_") || v.includes("your-");

        if (accessToken && creds.accountId && !isPlaceholder(creds.accountId) && creds.locationId && !isPlaceholder(creds.locationId)) {
          const reviewName = `${creds.accountId}/${creds.locationId}/reviews/${review.googleReviewId}`;
          await GoogleService.postReplyToGoogle(businessId, reviewName, parsed.data.text);
          postedToGoogle = true;
          reply = await prisma.reviewReply.update({
            where: { reviewId },
            data:  { postedToGoogle: true, postedAt: new Date() },
          });
        } else {
          googlePostError = "Google Business Profile not configured. Go to Integrations to connect.";
        }
      } catch (googleErr) {
        googlePostError = (googleErr as Error)?.message ?? String(googleErr);
        logger.warn(`Failed to post reply to Google: ${googlePostError}`);
      }
    }

    // Create notification
    await prisma.notification.create({
      data: {
        businessId,
        type:     "REPLY_POSTED",
        title:    `Reply to ${review.reviewerName}'s review`,
        message:  postedToGoogle
          ? `Your reply to ${review.reviewerName} has been saved and posted to Google.`
          : isPlacesReview
            ? `Your reply to ${review.reviewerName} has been saved locally. (Google Places reviews cannot be replied via API — visit Google Maps to reply there.)`
            : `Your reply to ${review.reviewerName} has been saved locally.`,
        reviewId: review.id,
      },
    });

    logger.info("Reply saved", { reviewId, postedToGoogle, userId: req.user?.id });

    return res.status(201).json({
      success: true,
      data:    { ...reply, postedToGoogle, isPlacesReview: !!isPlacesReview },
      message: postedToGoogle
        ? "Reply posted to Google successfully"
        : isPlacesReview
          ? "Reply saved locally. Note: Google Places reviews must be replied to directly on Google Maps."
          : `Reply saved locally${googlePostError ? ` (Google posting failed: ${googlePostError})` : ""}.`,
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/reviews/:id/reply/:replyId
// ─────────────────────────────────────────────────────────────────────────────

router.put(
  "/:id/reply/:replyId",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const { text } = req.body;
    if (!text?.trim()) {
      return res.status(400).json({ success: false, error: "Reply text required" });
    }

    const reviewId = normalizeString(req.params.id);
    const replyId  = normalizeString(req.params.replyId);
    if (!replyId || !reviewId) {
      return res.status(400).json({ success: false, error: "Invalid reply id" });
    }

    // Ownership check: the reply's parent review must belong to this tenant.
    const existing = await prisma.reviewReply.findFirst({
      where: { id: replyId, reviewId, review: { businessId } },
    });
    if (!existing) {
      return res.status(404).json({ success: false, error: "Reply not found" });
    }

    const reply = await prisma.reviewReply.update({
      where: { id: replyId },
      data:  { text: text.trim(), updatedAt: new Date() },
    });

    return res.json({ success: true, data: reply, message: "Reply updated" });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/reviews/:id/reply/:replyId
// ─────────────────────────────────────────────────────────────────────────────

router.delete(
  "/:id/reply/:replyId",
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const businessId = req.businessId!;
    const reviewId = normalizeString(req.params.id);
    const replyId  = normalizeString(req.params.replyId);
    if (!replyId || !reviewId) {
      return res.status(400).json({ success: false, error: "Invalid reply id" });
    }

    // Ownership check: the reply's parent review must belong to this tenant.
    const existing = await prisma.reviewReply.findFirst({
      where: { id: replyId, reviewId, review: { businessId } },
    });
    if (!existing) {
      return res.status(404).json({ success: false, error: "Reply not found" });
    }

    await prisma.reviewReply.delete({ where: { id: replyId } });
    return res.json({ success: true, message: "Reply deleted" });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function safeParseJson(value: string, fallback: unknown) {
  try { return JSON.parse(value); } catch { return fallback; }
}

export default router;
