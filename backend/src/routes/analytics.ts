import { Router, Response } from "express";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import {
  fetchUnifiedReviews, getDateFilter, monthKey, summarizeReviews, splitByChannel, UnifiedReview,
} from "../services/UnifiedReviewAnalytics";

const router = Router();
router.use(authenticate, requireTenant);

// Every endpoint below reads through fetchUnifiedReviews() so Google,
// Booking.com, and Expedia (and any future channel) are always combined the
// same way — see UnifiedReviewAnalytics.ts for the normalization rules
// (rating scale, sentiment derivation, keyword tokenization).

// ─── GET /api/analytics/summary ─────────────────────────────────────────────

router.get("/summary", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const all = await fetchUnifiedReviews(businessId);
  const { google, booking, expedia } = splitByChannel(all);

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const newThisMonth = all.filter((r) => r.date >= thisMonthStart).length;
  const newLastMonth = all.filter((r) => r.date >= lastMonthStart && r.date < thisMonthStart).length;
  const reviewGrowth = newLastMonth > 0 ? Math.round(((newThisMonth - newLastMonth) / newLastMonth) * 1000) / 10 : 0;

  return res.json({
    success: true,
    data: {
      ...summarizeReviews(all),
      reviewGrowth,
      newThisMonth,
      channels: {
        google: summarizeReviews(google),
        booking: summarizeReviews(booking),
        expedia: summarizeReviews(expedia),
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
    googleReviews: number; bookingReviews: number; expediaReviews: number;
  }> = {};

  for (const r of rows) {
    const key = monthKey(r.date);
    if (!buckets[key]) buckets[key] = { reviews: 0, totalRating: 0, positive: 0, negative: 0, neutral: 0, googleReviews: 0, bookingReviews: 0, expediaReviews: 0 };
    const b = buckets[key];
    b.reviews++;
    b.totalRating += r.rating5;
    if (r.sentiment === "POSITIVE") b.positive++;
    else if (r.sentiment === "NEGATIVE") b.negative++;
    else b.neutral++;
    if (r.channel === "google") b.googleReviews++;
    else if (r.channel === "booking") b.bookingReviews++;
    else b.expediaReviews++;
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
    }));

  return res.json({ success: true, data });
}));

// ─── GET /api/analytics/rating-distribution ─────────────────────────────────

router.get("/rating-distribution", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const rows = await fetchUnifiedReviews(businessId);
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
    });
  }

  return res.json({ success: true, data });
}));

export default router;
