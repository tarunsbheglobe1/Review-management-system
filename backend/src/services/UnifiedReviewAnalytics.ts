import { prisma } from "../lib/prisma";
import { scoreToStarBucket } from "../modules/bookingcom/utils/mapper";
import { tokenize } from "../modules/bookingcom/utils/keywordAnalysis";

// Single source of truth for merging review data across every connected
// channel (Google Business Profile, Booking.com, Expedia today; more OTAs
// will slot in here the same way) into one comparable shape. Every
// analytics/dashboard endpoint should read through this instead of querying
// `review`/`bookingComReview`/`expediaReview` directly — that's how the old
// analytics.ts silently went Google-only: each endpoint hand-rolled its own query.

export type Channel = "google" | "booking" | "expedia" | "agoda" | "airbnb" | "tripcom" | "hostelworld" | "hotelbeds" | "traveloka";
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

// Expedia's rating is already on the native 1-5 scale — no conversion, just
// the same bucket-style classification applied directly to the integer rating.
function expediaSentiment(rating: number): Sentiment {
  return ratingBucketToSentiment(rating);
}

export async function fetchUnifiedReviews(businessId: string, since?: Date): Promise<UnifiedReview[]> {
  const [googleRows, bookingRows, expediaRows] = await Promise.all([
    prisma.review.findMany({
      where: { businessId, ...(since ? { publishedAt: { gte: since } } : {}) },
      select: { publishedAt: true, rating: true, sentiment: true, keywords: true, reply: { select: { id: true } } },
    }),
    prisma.bookingComReview.findMany({
      where: { businessId, ...(since ? { createdTimestamp: { gte: since } } : {}) },
      select: { createdTimestamp: true, overallScore: true, isReplied: true, positiveReview: true, negativeReview: true },
    }),
    prisma.expediaReview.findMany({
      where: { businessId, ...(since ? { submittedAt: { gte: since } } : {}) },
      select: { submittedAt: true, rating: true, isReplied: true, reviewText: true },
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
    positiveTokens: tokenize(r.positiveReview),
    negativeTokens: tokenize(r.negativeReview),
  }));

  const expedia: UnifiedReview[] = expediaRows.map((r) => {
    const sentiment = expediaSentiment(r.rating);
    const bucket = Math.min(5, Math.max(1, r.rating)) as 1 | 2 | 3 | 4 | 5;
    // Expedia doesn't split review text into positive/negative fields like
    // Booking.com does — tokenize the single reviewText and attribute it to
    // whichever bucket the review's own sentiment falls into (neutral
    // reviews contribute to neither, matching Google's treatment above).
    const tokens = tokenize(r.reviewText);
    return {
      date: r.submittedAt,
      rating5: r.rating,
      ratingBucket: bucket,
      sentiment,
      channel: "expedia" as const,
      isReplied: r.isReplied,
      positiveTokens: sentiment === "POSITIVE" ? tokens : [],
      negativeTokens: sentiment === "NEGATIVE" ? tokens : [],
    };
  });

  return [...google, ...booking, ...expedia];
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

  return {
    totalReviews,
    averageRating: Math.round(averageRating * 100) / 100,
    positiveCount,
    negativeCount,
    neutralCount,
    repliedCount,
    unrepliedCount,
    replyRate,
  };
}

export function splitByChannel(rows: UnifiedReview[]): { google: UnifiedReview[]; booking: UnifiedReview[]; expedia: UnifiedReview[] } {
  return {
    google: rows.filter((r) => r.channel === "google"),
    booking: rows.filter((r) => r.channel === "booking"),
    expedia: rows.filter((r) => r.channel === "expedia"),
  };
}
