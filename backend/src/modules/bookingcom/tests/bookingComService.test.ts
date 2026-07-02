import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockPrisma,
  resolveAuth,
  fetchReviews,
  fetchNextPage,
  fetchPropertyScore,
  submitReply,
  upsertReview,
  findById,
  saveReplySuccess,
  findByHotel,
  recordSyncOutcome,
  startSyncLog,
  completeSyncLog,
  logReviewEvent,
  upsertScore,
  BookingAuthError,
  BookingApiError,
} = vi.hoisted(() => {
  class BookingAuthError extends Error {}
  class BookingApiError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.code = code;
    }
  }

  return {
    mockPrisma: { notification: { create: vi.fn().mockResolvedValue({}) } },
    resolveAuth: vi.fn(),
    fetchReviews: vi.fn(),
    fetchNextPage: vi.fn(),
    fetchPropertyScore: vi.fn(),
    submitReply: vi.fn(),
    upsertReview: vi.fn(),
    findById: vi.fn(),
    saveReplySuccess: vi.fn(),
    findByHotel: vi.fn(),
    recordSyncOutcome: vi.fn(),
    startSyncLog: vi.fn(),
    completeSyncLog: vi.fn(),
    logReviewEvent: vi.fn(),
    upsertScore: vi.fn(),
    BookingAuthError,
    BookingApiError,
  };
});

vi.mock("../../../lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("../auth/bookingAuth", () => ({ resolveAuth, BookingAuthError }));
vi.mock("../services/bookingApiClient", () => ({ fetchReviews, fetchNextPage, fetchPropertyScore, submitReply, BookingApiError }));
vi.mock("../repositories/bookingReviewRepository", () => ({ upsertReview, findById, saveReplySuccess }));
vi.mock("../repositories/bookingConfigRepository", () => ({ findByHotel, recordSyncOutcome }));
vi.mock("../repositories/bookingSyncLogRepository", () => ({ startSyncLog, completeSyncLog, logReviewEvent }));
vi.mock("../repositories/bookingPropertyScoreRepository", () => ({ upsertScore }));

import * as bookingComService from "../services/bookingComService";

function reviewsResponse(reviews: unknown[], nextPage: string | null = null) {
  return { errors: [], warnings: [], meta: { ruid: "r1", next_page: nextPage }, data: { reviews } };
}

beforeEach(() => {
  vi.clearAllMocks();
  startSyncLog.mockResolvedValue({ id: "synclog_1" });
  findByHotel.mockResolvedValue({ id: "config_1", replyEnabled: true });
  resolveAuth.mockResolvedValue({ baseUrl: "https://supply-xml.booking.com", authHeader: "Basic xyz", bookingHotelId: "bk_1" });
  fetchPropertyScore.mockResolvedValue({ errors: [], warnings: [], meta: { ruid: "r1" }, data: { scores: { review_score: { score: 8.5, review_count: 10 } } } });
});

describe("bookingComService.syncHotel", () => {
  it("imports new reviews, dedupes by hotelId+reviewId via the repository, and notifies on negative scores", async () => {
    fetchReviews.mockResolvedValue(
      reviewsResponse([
        { review_id: "r1", content: { language_code: "en" }, scoring: { review_score: 9 }, reviewer: { name: "A", is_genius: false }, created_timestamp: "2026-01-01 00:00:00", last_change_timestamp: "2026-01-01 00:00:00" },
        { review_id: "r2", content: { language_code: "en" }, scoring: { review_score: 2 }, reviewer: { name: "B", is_genius: false }, created_timestamp: "2026-01-02 00:00:00", last_change_timestamp: "2026-01-02 00:00:00" },
      ]),
    );
    upsertReview
      .mockResolvedValueOnce({ review: { id: "rv1", guestName: "A", overallScore: 9 }, outcome: "new" })
      .mockResolvedValueOnce({ review: { id: "rv2", guestName: "B", overallScore: 2 }, outcome: "new" });

    const result = await bookingComService.syncHotel("biz_1", "hotel_1", "manual");

    expect(result.status).toBe("SUCCESS");
    expect(result.newReviews).toBe(2);
    expect(result.pagesFetched).toBe(1);
    expect(upsertReview).toHaveBeenNthCalledWith(1, "biz_1", "hotel_1", "bk_1", expect.objectContaining({ review_id: "r1" }));
    expect(upsertReview).toHaveBeenNthCalledWith(2, "biz_1", "hotel_1", "bk_1", expect.objectContaining({ review_id: "r2" }));

    // Negative review (score 2 -> 1-star bucket) triggers a notification; the 9-score review doesn't.
    const notifTypes = mockPrisma.notification.create.mock.calls.map((c) => c[0].data.type);
    expect(notifTypes).toContain("BOOKING_NEGATIVE_REVIEW");
    expect(notifTypes).toContain("BOOKING_NEW_REVIEW");

    // Property score is refreshed and cached after the review pages are consumed.
    expect(upsertScore).toHaveBeenCalledWith("biz_1", "hotel_1", "bk_1", expect.objectContaining({ review_score: expect.any(Object) }));
  });

  it("follows meta.next_page until exhausted before finishing the run", async () => {
    fetchReviews.mockResolvedValue(
      reviewsResponse(
        [{ review_id: "r1", content: { language_code: "en" }, scoring: { review_score: 8 }, reviewer: { name: "A", is_genius: false }, created_timestamp: "2026-01-01 00:00:00", last_change_timestamp: "2026-01-01 00:00:00" }],
        "https://supply-xml.booking.com/review-api/properties/bk_1/reviews?cursor=page2",
      ),
    );
    fetchNextPage.mockResolvedValue(
      reviewsResponse([{ review_id: "r2", content: { language_code: "en" }, scoring: { review_score: 8 }, reviewer: { name: "B", is_genius: false }, created_timestamp: "2026-01-02 00:00:00", last_change_timestamp: "2026-01-02 00:00:00" }]),
    );
    upsertReview
      .mockResolvedValueOnce({ review: { id: "rv1", guestName: "A", overallScore: 8 }, outcome: "new" })
      .mockResolvedValueOnce({ review: { id: "rv2", guestName: "B", overallScore: 8 }, outcome: "new" });

    const result = await bookingComService.syncHotel("biz_1", "hotel_1", "manual");

    expect(result.pagesFetched).toBe(2);
    expect(result.reviewsFetched).toBe(2);
    expect(fetchNextPage).toHaveBeenCalledWith(expect.anything(), "https://supply-xml.booking.com/review-api/properties/bk_1/reviews?cursor=page2");
    expect(recordSyncOutcome).toHaveBeenCalledWith("config_1", expect.objectContaining({ syncCursor: null }));
  });

  it("marks the sync FAILED and notifies on auth failure, without throwing", async () => {
    resolveAuth.mockRejectedValue(new BookingAuthError("Booking.com machine account credentials are not configured."));

    const result = await bookingComService.syncHotel("biz_1", "hotel_1", "cron");

    expect(result.status).toBe("FAILED");
    expect(result.error).toMatch(/credentials/);
    expect(completeSyncLog).toHaveBeenCalledWith("synclog_1", expect.objectContaining({ status: "FAILED" }));
    expect(recordSyncOutcome).toHaveBeenCalledWith("config_1", expect.objectContaining({ success: false, healthStatus: "error" }));

    const notifTypes = mockPrisma.notification.create.mock.calls.map((c) => c[0].data.type);
    expect(notifTypes).toContain("BOOKING_AUTH_EXPIRED");
  });

  it("reports PARTIAL status when some reviews fail to upsert but others succeed", async () => {
    fetchReviews.mockResolvedValue(
      reviewsResponse([
        { review_id: "r1", content: { language_code: "en" }, scoring: { review_score: 9 }, reviewer: { name: "A", is_genius: false }, created_timestamp: "2026-01-01 00:00:00", last_change_timestamp: "2026-01-01 00:00:00" },
        { review_id: "r2", content: { language_code: "en" }, scoring: { review_score: 7 }, reviewer: { name: "B", is_genius: false }, created_timestamp: "2026-01-02 00:00:00", last_change_timestamp: "2026-01-02 00:00:00" },
      ]),
    );
    upsertReview
      .mockResolvedValueOnce({ review: { id: "rv1", guestName: "A", overallScore: 9 }, outcome: "new" })
      .mockRejectedValueOnce(new Error("DB write failed"));

    const result = await bookingComService.syncHotel("biz_1", "hotel_1", "manual");

    expect(result.status).toBe("PARTIAL");
    expect(result.newReviews).toBe(1);
    expect(result.failedReviews).toBe(1);
  });
});

describe("bookingComService.postReply", () => {
  it("marks the reply FAILED and notifies when Booking.com reports an error", async () => {
    findById.mockResolvedValue({ id: "rv1", hotelId: "hotel_1", bookingHotelId: "bk_1", reviewId: "r1", guestName: "A", replyText: null, isReplied: false });
    submitReply.mockRejectedValue(new BookingApiError("Booking.com API reported error(s): Reply too long", "API_REPORTED_ERROR"));

    const result = await bookingComService.postReply("biz_1", "rv1", "Thanks for staying!", "user_1");

    expect(result.posted).toBe(false);
    expect(saveReplySuccess).not.toHaveBeenCalled();
    const notifTypes = mockPrisma.notification.create.mock.calls.map((c) => c[0].data.type);
    expect(notifTypes).toContain("BOOKING_REPLY_FAILED");
  });

  it("marks the reply POSTED when Booking.com accepts it", async () => {
    findById.mockResolvedValue({ id: "rv1", hotelId: "hotel_1", bookingHotelId: "bk_1", reviewId: "r1", guestName: "A", replyText: null, isReplied: false });
    submitReply.mockResolvedValue({ meta: { ruid: "r1" }, warnings: [], errors: [] });

    const result = await bookingComService.postReply("biz_1", "rv1", "Thanks for staying!", "user_1");

    expect(result.posted).toBe(true);
    expect(saveReplySuccess).toHaveBeenCalledWith("biz_1", "rv1", "Thanks for staying!");
  });

  it("refuses to reply when the hotel config has replies disabled", async () => {
    findById.mockResolvedValue({ id: "rv1", hotelId: "hotel_1", bookingHotelId: "bk_1", reviewId: "r1", guestName: "A", replyText: null, isReplied: false });
    findByHotel.mockResolvedValue({ id: "config_1", replyEnabled: false });

    await expect(bookingComService.postReply("biz_1", "rv1", "Thanks!", "user_1")).rejects.toThrow(/disabled/);
  });
});
