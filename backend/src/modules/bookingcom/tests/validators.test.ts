import { describe, it, expect } from "vitest";
import {
  replySchema,
  MAX_REPLY_LENGTH,
  hotelConfigSchema,
  isDuplicateReply,
  isScoreOnlyReview,
} from "../validators/booking.validators";

describe("replySchema", () => {
  it("rejects empty replies", () => {
    expect(replySchema.safeParse({ text: "" }).success).toBe(false);
    expect(replySchema.safeParse({ text: "   " }).success).toBe(false);
  });

  it("trims whitespace", () => {
    const result = replySchema.safeParse({ text: "  Thank you for staying with us!  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.text).toBe("Thank you for staying with us!");
  });

  it("rejects replies exceeding the maximum length", () => {
    const tooLong = "a".repeat(MAX_REPLY_LENGTH + 1);
    expect(replySchema.safeParse({ text: tooLong }).success).toBe(false);
  });

  it("accepts replies at exactly the maximum length", () => {
    const atLimit = "a".repeat(MAX_REPLY_LENGTH);
    expect(replySchema.safeParse({ text: atLimit }).success).toBe(true);
  });
});

describe("hotelConfigSchema", () => {
  it("requires a Booking Hotel ID", () => {
    expect(hotelConfigSchema.safeParse({ bookingHotelId: "" }).success).toBe(false);
  });

  it("defaults environment to production", () => {
    const result = hotelConfigSchema.safeParse({ bookingHotelId: "12345" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.environment).toBe("production");
  });

  it("rejects an invalid apiBaseUrl", () => {
    expect(hotelConfigSchema.safeParse({ bookingHotelId: "12345", apiBaseUrl: "not-a-url" }).success).toBe(false);
  });
});

describe("isDuplicateReply", () => {
  it("flags identical text (after trim) as duplicate", () => {
    expect(isDuplicateReply("Thanks for staying!", "Thanks for staying!")).toBe(true);
    expect(isDuplicateReply("  Thanks for staying!  ", "Thanks for staying!")).toBe(true);
  });

  it("does not flag different text or no prior reply", () => {
    expect(isDuplicateReply("Thanks!", "Different reply")).toBe(false);
    expect(isDuplicateReply(null, "First reply")).toBe(false);
    expect(isDuplicateReply(undefined, "First reply")).toBe(false);
  });
});

describe("isScoreOnlyReview", () => {
  it("flags a review with no positive or negative text as score-only", () => {
    expect(isScoreOnlyReview(null, null)).toBe(true);
    expect(isScoreOnlyReview("", "")).toBe(true);
    expect(isScoreOnlyReview("   ", undefined)).toBe(true);
  });

  it("does not flag a review with a written comment", () => {
    expect(isScoreOnlyReview("Great stay", null)).toBe(false);
    expect(isScoreOnlyReview(null, "Noisy room")).toBe(false);
    expect(isScoreOnlyReview("Great stay", "Noisy room")).toBe(false);
  });
});

