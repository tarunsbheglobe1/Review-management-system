import { describe, it, expect } from "vitest";
import { normalizeScore, scoreToStarBucket, hasReviewChanged, mapRawReviewToCreateData } from "../utils/mapper";
import { BookingComRawReview } from "../entities/booking.entities";

const rawReview: BookingComRawReview = {
  review_id: "rv_1",
  reservation_id: 87654321,
  created_timestamp: "2026-05-01 10:00:00",
  last_change_timestamp: "2026-05-01 10:00:00",
  content: {
    language_code: "en",
    headline: "A lovely stay",
    positive: "Great stay",
    negative: null,
  },
  scoring: {
    review_score: 8.7,
    clean: 9,
    facilities: 8,
    location: 9,
    services: 8,
    staff: 9,
    value: 8,
  },
  reviewer: {
    country_code: "US",
    name: "  Jane Doe  ",
    is_genius: false,
  },
};

describe("normalizeScore", () => {
  it("clamps to the 0-10 range", () => {
    expect(normalizeScore(-5)).toBe(0);
    expect(normalizeScore(15)).toBe(10);
  });

  it("rounds to two decimal places", () => {
    expect(normalizeScore(8.7495)).toBe(8.75);
  });

  it("returns 0 for null/undefined/NaN input", () => {
    expect(normalizeScore(NaN)).toBe(0);
    expect(normalizeScore(null)).toBe(0);
    expect(normalizeScore(undefined)).toBe(0);
  });
});

describe("scoreToStarBucket", () => {
  it("buckets Booking.com's 0-10 scale into 1-5 stars", () => {
    expect(scoreToStarBucket(10)).toBe(5);
    expect(scoreToStarBucket(9)).toBe(5);
    expect(scoreToStarBucket(8)).toBe(4);
    expect(scoreToStarBucket(6)).toBe(3);
    expect(scoreToStarBucket(4)).toBe(2);
    expect(scoreToStarBucket(1)).toBe(1);
    expect(scoreToStarBucket(0)).toBe(1);
  });
});

describe("mapRawReviewToCreateData", () => {
  it("trims guest name and maps fields for the businessId/hotelId/bookingHotelId given", () => {
    const data = mapRawReviewToCreateData(rawReview, "biz_1", "hotel_1", "bk_hotel_1");
    expect(data.businessId).toBe("biz_1");
    expect(data.hotelId).toBe("hotel_1");
    expect(data.bookingHotelId).toBe("bk_hotel_1");
    expect(data.guestName).toBe("Jane Doe");
    expect(data.overallScore).toBe(8.7);
    expect(data.reviewId).toBe("rv_1");
    expect(data.reservationId).toBe("87654321");
    expect(data.headline).toBe("A lovely stay");
    expect(data.cleanScore).toBe(9);
  });

  it("falls back to 'Anonymous Guest' when reviewer.name is missing", () => {
    const data = mapRawReviewToCreateData(
      { ...rawReview, reviewer: { ...rawReview.reviewer, name: "" } },
      "biz_1",
      "hotel_1",
      "bk_hotel_1",
    );
    expect(data.guestName).toBe("Anonymous Guest");
  });

  it("stores the full raw response for audit purposes", () => {
    const data = mapRawReviewToCreateData(rawReview, "biz_1", "hotel_1", "bk_hotel_1");
    expect(JSON.parse(data.rawApiResponse as string).review_id).toBe("rv_1");
  });
});

describe("hasReviewChanged", () => {
  const existing = {
    guestName: "Jane Doe",
    overallScore: 8.7,
    positiveReview: "Great stay",
    negativeReview: null,
    lastChangedTimestamp: new Date("2026-05-01T10:00:00.000Z"),
    isReplied: false,
    replyText: null,
  };

  it("returns false when nothing meaningful changed", () => {
    expect(hasReviewChanged(existing, rawReview)).toBe(false);
  });

  it("returns true when the score changed", () => {
    expect(hasReviewChanged(existing, { ...rawReview, scoring: { ...rawReview.scoring, review_score: 5 } })).toBe(true);
  });

  it("returns true when comments changed", () => {
    expect(hasReviewChanged(existing, { ...rawReview, content: { ...rawReview.content, negative: "Noisy room" } })).toBe(true);
  });

  it("returns true when a reply was added", () => {
    expect(hasReviewChanged(existing, { ...rawReview, reply: { text: "Thanks!", last_change_timestamp: "2026-05-02 10:00:00" } })).toBe(true);
  });
});
