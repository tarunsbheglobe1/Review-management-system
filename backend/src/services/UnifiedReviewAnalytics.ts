import { prisma } from "../lib/prisma";
import { scoreToStarBucket } from "../modules/bookingcom/utils/mapper";
import { tokenize } from "../modules/bookingcom/utils/keywordAnalysis";

// Single source of truth for merging review data across every connected
// channel (Google Business Profile, Booking.com, Expedia, Agoda, TripAdvisor)
// into one comparable shape. Every analytics/dashboard/reporting endpoint
// should read through this instead of querying `review`/`bookingComReview`/
// etc. directly — that's how the old analytics.ts silently went Google-only:
// each endpoint hand-rolled its own query. Keep this list in sync with every
// review-bearing channel model in schema.prisma — a channel modeled there but
// missing here is a silent undercount everywhere reports read from this file.

export type Channel = "google" | "booking" | "expedia" | "agoda" | "tripadvisor" | "airbnb";
export type Sentiment = "POSITIVE" | "NEGATIVE" | "NEUTRAL";

export interface UnifiedReview {
  date: Date;
  /** Normalized to Google's native 1-5 scale (continuous) so channels are comparable in averages. */
  rating5: number;
  /** Integer 1-5 bucket for distribution charts — Google's rating as-is, Booking.com via scoreToStarBucket (same bucketing the Booking.com-only dashboard already uses). */
  ratingBucket: 1 | 2 | 3 | 4 | 5;
  sentiment: Sentiment;
  channel: Channel;
  isReplied: boolean;
  /** When a reply was actually made — null if unreplied. Drives reply-time reporting. */
  repliedAt: Date | null;
  positiveTokens: string[];
  negativeTokens: string[];
}

// Booking.com's overallScore is 0-10 (see BookingComReview.overallScore comment
// in schema.prisma) — divide by 2 to land on Google's 1-5 scale. This is a
// linear conversion (continuous), distinct from scoreToStarBucket()'s integer
// bucketing used below for sentiment classification.
const BOOKING_TO_FIVE_SCALE = 2;

// Shared 1-5 bucket → sentiment classification, exported so any other
// channel-agnostic feature (e.g. UnifiedAiReplyQueue.ts) reads sentiment the
// same way — a review shouldn't look "positive" in one part of the product
// and "neutral" in another.
export function ratingBucketToSentiment(bucket: number): Sentiment {
  if (bucket >= 4) return "POSITIVE";
  if (bucket <= 2) return "NEGATIVE";
  return "NEUTRAL";
}

// Booking.com has no stored sentiment field. Classify it with the exact same
// bucket thresholds bookingDashboardService.ts already uses for its own
// positive/negative counts so a review's sentiment reads identically
// everywhere in the product, not just in this merged view.
function bookingSentiment(score: number): Sentiment {
  return ratingBucketToSentiment(scoreToStarBucket(score));
}

function normalizeGoogleSentiment(value: string): Sentiment {
  return value === "POSITIVE" || value === "NEGATIVE" ? value : "NEUTRAL";
}

// Expedia/Agoda/TripAdvisor all report a native 1-5 rating with no stored
// sentiment field — same bucket-style classification applied directly.
function otaSentiment(rating: number): Sentiment {
  return ratingBucketToSentiment(rating);
}

// Expedia/Agoda/TripAdvisor/Airbnb are structurally identical (native 1-5
// rating, single reviewText, flat isReplied/replyText/replyTimestamp, no
// relation) — one mapper covers all four instead of four near-identical blocks.
function mapSimpleOtaRow(
  channel: "expedia" | "agoda" | "tripadvisor" | "airbnb",
  r: { submittedAt: Date; rating: number; isReplied: boolean; reviewText: string; replyTimestamp: Date | null },
): UnifiedReview {
  const sentiment = otaSentiment(r.rating);
  const bucket = Math.min(5, Math.max(1, r.rating)) as 1 | 2 | 3 | 4 | 5;
  // These channels don't split review text into positive/negative fields
  // like Booking.com does — tokenize the single reviewText and attribute it
  // to whichever bucket the review's own sentiment falls into (neutral
  // reviews contribute to neither, matching Google's treatment below).
  const tokens = tokenize(r.reviewText);
  return {
    date: r.submittedAt,
    rating5: r.rating,
    ratingBucket: bucket,
    sentiment,
    channel,
    isReplied: r.isReplied,
    repliedAt: r.isReplied ? r.replyTimestamp : null,
    positiveTokens: sentiment === "POSITIVE" ? tokens : [],
    negativeTokens: sentiment === "NEGATIVE" ? tokens : [],
  };
}

export async function fetchUnifiedReviews(businessId: string, since?: Date): Promise<UnifiedReview[]> {
  const [googleRows, bookingRows, expediaRows, agodaRows, tripadvisorRows, airbnbRows] = await Promise.all([
    prisma.review.findMany({
      where: { businessId, ...(since ? { publishedAt: { gte: since } } : {}) },
      select: { publishedAt: true, rating: true, sentiment: true, keywords: true, reply: { select: { id: true, createdAt: true } } },
    }),
    prisma.bookingComReview.findMany({
      where: { businessId, ...(since ? { createdTimestamp: { gte: since } } : {}) },
      select: { createdTimestamp: true, overallScore: true, isReplied: true, positiveReview: true, negativeReview: true, replyTimestamp: true },
    }),
    prisma.expediaReview.findMany({
      where: { businessId, ...(since ? { submittedAt: { gte: since } } : {}) },
      select: { submittedAt: true, rating: true, isReplied: true, reviewText: true, replyTimestamp: true },
    }),
    prisma.agodaReview.findMany({
      where: { businessId, ...(since ? { submittedAt: { gte: since } } : {}) },
      select: { submittedAt: true, rating: true, isReplied: true, reviewText: true, replyTimestamp: true },
    }),
    prisma.tripAdvisorReview.findMany({
      where: { businessId, ...(since ? { submittedAt: { gte: since } } : {}) },
      select: { submittedAt: true, rating: true, isReplied: true, reviewText: true, replyTimestamp: true },
    }),
    prisma.airbnbReview.findMany({
      where: { businessId, ...(since ? { submittedAt: { gte: since } } : {}) },
      select: { submittedAt: true, rating: true, isReplied: true, reviewText: true, replyTimestamp: true },
    }),
  ]);

  const google: UnifiedReview[] = googleRows.map((r) => {
    const sentiment = normalizeGoogleSentiment(r.sentiment);
    let keywords: string[] = [];
    try {
      const parsed = JSON.parse(r.keywords);
      if (Array.isArray(parsed)) keywords = parsed;
    } catch {
      // Malformed keywords blob — treat as no keywords rather than failing the whole request.
    }
    const bucket = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    return {
      date: r.publishedAt,
      rating5: r.rating,
      ratingBucket: bucket,
      sentiment,
      channel: "google" as const,
      isReplied: !!r.reply,
      repliedAt: r.reply?.createdAt ?? null,
      positiveTokens: sentiment === "POSITIVE" ? keywords : [],
      negativeTokens: sentiment === "NEGATIVE" ? keywords : [],
    };
  });

  const booking: UnifiedReview[] = bookingRows.map((r) => ({
    date: r.createdTimestamp,
    rating5: Math.round((r.overallScore / BOOKING_TO_FIVE_SCALE) * 100) / 100,
    ratingBucket: scoreToStarBucket(r.overallScore),
    sentiment: bookingSentiment(r.overallScore),
    channel: "booking" as const,
    isReplied: r.isReplied,
    repliedAt: r.isReplied ? r.replyTimestamp : null,
    positiveTokens: tokenize(r.positiveReview),
    negativeTokens: tokenize(r.negativeReview),
  }));

  const expedia = expediaRows.map((r) => mapSimpleOtaRow("expedia", r));
  const agoda = agodaRows.map((r) => mapSimpleOtaRow("agoda", r));
  const tripadvisor = tripadvisorRows.map((r) => mapSimpleOtaRow("tripadvisor", r));
  const airbnb = airbnbRows.map((r) => mapSimpleOtaRow("airbnb", r));

  return [...google, ...booking, ...expedia, ...agoda, ...tripadvisor, ...airbnb];
}

export function getDateFilter(period: string): Date {
  const now = new Date();
  switch (period) {
    case "7d":  return new Date(now.getTime() - 7  * 86400000);
    case "30d": return new Date(now.getTime() - 30 * 86400000);
    case "90d": return new Date(now.getTime() - 90 * 86400000);
    default:    return new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
  }
}

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export interface ReviewSummaryStats {
  totalReviews: number;
  averageRating: number;
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  repliedCount: number;
  unrepliedCount: number;
  replyRate: number;
  /** Average time from review to reply, in hours — null when nothing in this set has both a date and a reply timestamp. */
  avgReplyTimeHours: number | null;
}

export function summarizeReviews(rows: UnifiedReview[]): ReviewSummaryStats {
  const totalReviews = rows.length;
  const positiveCount = rows.filter((r) => r.sentiment === "POSITIVE").length;
  const negativeCount = rows.filter((r) => r.sentiment === "NEGATIVE").length;
  const neutralCount = totalReviews - positiveCount - negativeCount;
  const repliedCount = rows.filter((r) => r.isReplied).length;
  const unrepliedCount = totalReviews - repliedCount;
  const averageRating = totalReviews > 0 ? rows.reduce((s, r) => s + r.rating5, 0) / totalReviews : 0;
  const replyRate = totalReviews > 0 ? Math.round((repliedCount / totalReviews) * 1000) / 10 : 0;

  // Only rows with a real repliedAt after the review date count — guards
  // against bad/backfilled timestamps producing a negative or nonsensical average.
  const replyDurationsMs = rows
    .filter((r) => r.repliedAt && r.repliedAt.getTime() >= r.date.getTime())
    .map((r) => r.repliedAt!.getTime() - r.date.getTime());
  const avgReplyTimeHours = replyDurationsMs.length > 0
    ? Math.round((replyDurationsMs.reduce((s, ms) => s + ms, 0) / replyDurationsMs.length / 3_600_000) * 10) / 10
    : null;

  return {
    totalReviews,
    averageRating: Math.round(averageRating * 100) / 100,
    positiveCount,
    negativeCount,
    neutralCount,
    repliedCount,
    unrepliedCount,
    replyRate,
    avgReplyTimeHours,
  };
}

export function splitByChannel(rows: UnifiedReview[]): Record<Channel, UnifiedReview[]> {
  return {
    google: rows.filter((r) => r.channel === "google"),
    booking: rows.filter((r) => r.channel === "booking"),
    expedia: rows.filter((r) => r.channel === "expedia"),
    agoda: rows.filter((r) => r.channel === "agoda"),
    tripadvisor: rows.filter((r) => r.channel === "tripadvisor"),
    airbnb: rows.filter((r) => r.channel === "airbnb"),
  };
}
