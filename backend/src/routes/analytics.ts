import { Router, Response } from "express";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { prisma } from "../lib/prisma";
import {
  fetchUnifiedReviews, getDateFilter, monthKey, summarizeReviews, splitByChannel, UnifiedReview,
} from "../services/UnifiedReviewAnalytics";
import { RANGE_LABELS, RangeKey, isRangeKey, resolveRange } from "../utils/dateRange";

const router = Router();
router.use(authenticate, requireTenant);

// Every endpoint below reads through fetchUnifiedReviews() so Google,
// Booking.com, Expedia, Agoda, and TripAdvisor are always combined the same
// way — see UnifiedReviewAnalytics.ts for the normalization rules (rating
// scale, sentiment derivation, keyword tokenization).

// ─── GET /api/analytics/summary?range=7d|15d|thisMonth|lastMonth|thisYear|lastYear ──

router.get("/summary", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const rangeKey: RangeKey = isRangeKey(req.query.range) ? req.query.range : "7d";
  const { start, end } = resolveRange(rangeKey);

  const all = await fetchUnifiedReviews(businessId);
  const inRange = all.filter((r) => r.date >= start && r.date < end);
  const { google, booking, expedia, agoda, tripadvisor } = splitByChannel(inRange);

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const newThisMonth = all.filter((r) => r.date >= thisMonthStart).length;
  const newLastMonth = all.filter((r) => r.date >= lastMonthStart && r.date < thisMonthStart).length;
  const reviewGrowth = newLastMonth > 0 ? Math.round(((newThisMonth - newLastMonth) / newLastMonth) * 1000) / 10 : 0;

  return res.json({
    success: true,
    data: {
      ...summarizeReviews(inRange),
      // Lifetime total, independent of the selected range — the frontend
      // uses this (not the range-scoped totalReviews above) to decide
      // whether the tenant has any data at all, so a real tenant with no
      // reviews in, say, the last 7 days doesn't get shown the "connect
      // Google, you have no reviews" onboarding banner by mistake.
      totalReviewsAllTime: all.length,
      range: { key: rangeKey, label: RANGE_LABELS[rangeKey], start: start.toISOString(), end: end.toISOString() },
      reviewGrowth,
      newThisMonth,
      channels: {
        google: summarizeReviews(google),
        booking: summarizeReviews(booking),
        expedia: summarizeReviews(expedia),
        agoda: summarizeReviews(agoda),
        tripadvisor: summarizeReviews(tripadvisor),
      },
    },
  });
}));

// ─── GET /api/analytics/trends ──────────────────────────────────────────────

router.get("/trends", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const period = (req.query.period as string) || "1y";
  const since = getDateFilter(period);

  const rows = await fetchUnifiedReviews(businessId, since);

  const buckets: Record<string, {
    reviews: number; totalRating: number; positive: number; negative: number; neutral: number;
    googleReviews: number; bookingReviews: number; expediaReviews: number; agodaReviews: number; tripadvisorReviews: number;
  }> = {};

  for (const r of rows) {
    const key = monthKey(r.date);
    if (!buckets[key]) {
      buckets[key] = {
        reviews: 0, totalRating: 0, positive: 0, negative: 0, neutral: 0,
        googleReviews: 0, bookingReviews: 0, expediaReviews: 0, agodaReviews: 0, tripadvisorReviews: 0,
      };
    }
    const b = buckets[key];
    b.reviews++;
    b.totalRating += r.rating5;
    if (r.sentiment === "POSITIVE") b.positive++;
    else if (r.sentiment === "NEGATIVE") b.negative++;
    else b.neutral++;
    // Explicit per-channel switch — a silent else-catch-all here previously
    // miscounted every non-google/booking review as "expedia" once other
    // channels were added, so this must stay exhaustive as new channels arrive.
    switch (r.channel) {
      case "google":      b.googleReviews++; break;
      case "booking":     b.bookingReviews++; break;
      case "expedia":     b.expediaReviews++; break;
      case "agoda":       b.agodaReviews++; break;
      case "tripadvisor": b.tripadvisorReviews++; break;
    }
  }

  const data = Object.entries(buckets)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, b]) => ({
      date: month,
      reviews: b.reviews,
      avgRating: b.reviews > 0 ? Math.round((b.totalRating / b.reviews) * 100) / 100 : 0,
      positive: b.positive,
      negative: b.negative,
      neutral: b.neutral,
      googleReviews: b.googleReviews,
      bookingReviews: b.bookingReviews,
      expediaReviews: b.expediaReviews,
      agodaReviews: b.agodaReviews,
      tripadvisorReviews: b.tripadvisorReviews,
    }));

  return res.json({ success: true, data });
}));

// ─── GET /api/analytics/rating-distribution ─────────────────────────────────

router.get("/rating-distribution", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const rangeKey: RangeKey = isRangeKey(req.query.range) ? req.query.range : "7d";
  const { start, end } = resolveRange(rangeKey);

  const all = await fetchUnifiedReviews(businessId);
  const rows = all.filter((r) => r.date >= start && r.date < end);
  const total = rows.length;

  const data = [5, 4, 3, 2, 1].map((rating) => {
    const matching = rows.filter((r) => r.ratingBucket === rating);
    const count = matching.length;
    return {
      rating,
      count,
      percentage: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
      google: matching.filter((r) => r.channel === "google").length,
      booking: matching.filter((r) => r.channel === "booking").length,
      expedia: matching.filter((r) => r.channel === "expedia").length,
      agoda: matching.filter((r) => r.channel === "agoda").length,
      tripadvisor: matching.filter((r) => r.channel === "tripadvisor").length,
    };
  });

  return res.json({ success: true, data });
}));

// ─── GET /api/analytics/sentiment-trends ────────────────────────────────────

router.get("/sentiment-trends", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const period = (req.query.period as string) || "1y";
  const since = getDateFilter(period);

  const rows = await fetchUnifiedReviews(businessId, since);

  const buckets: Record<string, { total: number; positive: number; negative: number; neutral: number }> = {};
  for (const r of rows) {
    const key = monthKey(r.date);
    if (!buckets[key]) buckets[key] = { total: 0, positive: 0, negative: 0, neutral: 0 };
    buckets[key].total++;
    if (r.sentiment === "POSITIVE") buckets[key].positive++;
    else if (r.sentiment === "NEGATIVE") buckets[key].negative++;
    else buckets[key].neutral++;
  }

  const data = Object.entries(buckets)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({
      date,
      positive: b.total > 0 ? Math.round((b.positive / b.total) * 100) : 0,
      negative: b.total > 0 ? Math.round((b.negative / b.total) * 100) : 0,
      neutral: b.total > 0 ? Math.round((b.neutral / b.total) * 100) : 0,
    }));

  return res.json({ success: true, data });
}));

// ─── GET /api/analytics/keywords ────────────────────────────────────────────

router.get("/keywords", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const rows = await fetchUnifiedReviews(businessId);

  const freq: Record<string, { count: number; positive: number; negative: number; sources: Set<UnifiedReview["channel"]> }> = {};

  const tally = (words: string[], channel: UnifiedReview["channel"], bucket: "positive" | "negative") => {
    for (const kw of words) {
      if (!kw) continue;
      if (!freq[kw]) freq[kw] = { count: 0, positive: 0, negative: 0, sources: new Set() };
      freq[kw].count++;
      freq[kw][bucket]++;
      freq[kw].sources.add(channel);
    }
  };

  for (const r of rows) {
    tally(r.positiveTokens, r.channel, "positive");
    tally(r.negativeTokens, r.channel, "negative");
  }

  const data = Object.entries(freq)
    .map(([word, f]) => ({
      word,
      count: f.count,
      sentiment: f.positive >= f.negative ? "positive" as const : "negative" as const,
      channels: Array.from(f.sources),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  return res.json({ success: true, data });
}));

// ─── GET /api/analytics/monthly-comparison ──────────────────────────────────

router.get("/monthly-comparison", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const now = new Date();

  // Need up to 18 months back (6 months this-year window + up to a year further back
  // for the matching last-year window), fetched once instead of per-iteration.
  const since = new Date(now.getFullYear() - 1, now.getMonth() - 5, 1);
  const rows = await fetchUnifiedReviews(businessId, since);

  const data = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const dLast = new Date(now.getFullYear() - 1, now.getMonth() - i, 1);
    const dEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const dLastEnd = new Date(dLast.getFullYear(), dLast.getMonth() + 1, 1);

    const thisYearRows = rows.filter((r) => r.date >= d && r.date < dEnd);
    const lastYearRows = rows.filter((r) => r.date >= dLast && r.date < dLastEnd);

    data.push({
      month: d.toLocaleDateString("en-US", { month: "short" }),
      thisYear: thisYearRows.length,
      lastYear: lastYearRows.length,
      thisYearGoogle: thisYearRows.filter((r) => r.channel === "google").length,
      thisYearBooking: thisYearRows.filter((r) => r.channel === "booking").length,
      thisYearExpedia: thisYearRows.filter((r) => r.channel === "expedia").length,
      thisYearAgoda: thisYearRows.filter((r) => r.channel === "agoda").length,
      thisYearTripadvisor: thisYearRows.filter((r) => r.channel === "tripadvisor").length,
    });
  }

  return res.json({ success: true, data });
}));

// ─── GET /api/analytics/export?range=...&format=csv ─────────────────────────
// Unified export across all 5 channels for the selected range — the only
// existing export (/api/reviews/export) is Google-only and ignores every
// filter. This pulls real display fields (reviewer, text) directly from each
// channel's own table rather than through fetchUnifiedReviews(), which is
// deliberately a slimmer aggregation-only shape.

function csvEscape(s: string): string {
  return `"${s.replace(/"/g, '""')}"`;
}

router.get("/export", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const format = typeof req.query.format === "string" ? req.query.format : "csv";
  if (format !== "csv") {
    return res.status(400).json({ success: false, error: "Unsupported format. Use csv." });
  }

  const rangeKey: RangeKey = isRangeKey(req.query.range) ? req.query.range : "all";
  const { start, end } = resolveRange(rangeKey);
  const dateWindow = { gte: start, lt: end };

  const [googleRows, bookingRows, expediaRows, agodaRows, tripadvisorRows] = await Promise.all([
    prisma.review.findMany({
      where: { businessId, publishedAt: dateWindow },
      select: { reviewerName: true, text: true, rating: true, publishedAt: true, sentiment: true, reply: { select: { text: true, createdAt: true } } },
      orderBy: { publishedAt: "desc" },
    }),
    prisma.bookingComReview.findMany({
      where: { businessId, createdTimestamp: dateWindow },
      select: { guestName: true, headline: true, positiveReview: true, negativeReview: true, overallScore: true, createdTimestamp: true, isReplied: true, replyText: true, replyTimestamp: true },
      orderBy: { createdTimestamp: "desc" },
    }),
    prisma.expediaReview.findMany({
      where: { businessId, submittedAt: dateWindow },
      select: { guestName: true, reviewText: true, rating: true, submittedAt: true, isReplied: true, replyText: true, replyTimestamp: true },
      orderBy: { submittedAt: "desc" },
    }),
    prisma.agodaReview.findMany({
      where: { businessId, submittedAt: dateWindow },
      select: { guestName: true, reviewText: true, rating: true, submittedAt: true, isReplied: true, replyText: true, replyTimestamp: true },
      orderBy: { submittedAt: "desc" },
    }),
    prisma.tripAdvisorReview.findMany({
      where: { businessId, submittedAt: dateWindow },
      select: { guestName: true, reviewText: true, rating: true, submittedAt: true, isReplied: true, replyText: true, replyTimestamp: true },
      orderBy: { submittedAt: "desc" },
    }),
  ]);

  interface ExportRow {
    channel: string; reviewer: string; rating5: number; date: Date;
    isReplied: boolean; repliedAt: Date | null; replyText: string; text: string;
  }

  const rows: ExportRow[] = [
    ...googleRows.map((r): ExportRow => ({
      channel: "Google", reviewer: r.reviewerName, rating5: r.rating, date: r.publishedAt,
      isReplied: !!r.reply, repliedAt: r.reply?.createdAt ?? null, replyText: r.reply?.text ?? "", text: r.text,
    })),
    ...bookingRows.map((r): ExportRow => ({
      channel: "Booking.com", reviewer: r.guestName, rating5: Math.round((r.overallScore / 2) * 100) / 100, date: r.createdTimestamp,
      isReplied: r.isReplied, repliedAt: r.isReplied ? r.replyTimestamp : null, replyText: r.replyText ?? "",
      text: [r.headline, r.positiveReview, r.negativeReview].filter(Boolean).join(" | "),
    })),
    ...expediaRows.map((r): ExportRow => ({
      channel: "Expedia", reviewer: r.guestName, rating5: r.rating, date: r.submittedAt,
      isReplied: r.isReplied, repliedAt: r.isReplied ? r.replyTimestamp : null, replyText: r.replyText ?? "", text: r.reviewText,
    })),
    ...agodaRows.map((r): ExportRow => ({
      channel: "Agoda", reviewer: r.guestName, rating5: r.rating, date: r.submittedAt,
      isReplied: r.isReplied, repliedAt: r.isReplied ? r.replyTimestamp : null, replyText: r.replyText ?? "", text: r.reviewText,
    })),
    ...tripadvisorRows.map((r): ExportRow => ({
      channel: "TripAdvisor", reviewer: r.guestName, rating5: r.rating, date: r.submittedAt,
      isReplied: r.isReplied, repliedAt: r.isReplied ? r.replyTimestamp : null, replyText: r.replyText ?? "", text: r.reviewText,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  const header = "Channel,Reviewer,Rating (out of 5),Date,Replied,Reply Date,Review Text,Reply Text";
  const csvRows = rows.map((r) => [
    r.channel,
    csvEscape(r.reviewer),
    r.rating5,
    r.date.toISOString(),
    r.isReplied ? "Yes" : "No",
    r.repliedAt ? r.repliedAt.toISOString() : "",
    csvEscape(r.text),
    csvEscape(r.replyText),
  ].join(","));

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename=review-report-${rangeKey}-${Date.now()}.csv`);
  return res.send([header, ...csvRows].join("\n"));
}));

export default router;
