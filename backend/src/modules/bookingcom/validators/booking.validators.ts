import { z } from "zod";

export const MAX_REPLY_LENGTH = 4000;

export const replySchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Reply text is required")
    .max(MAX_REPLY_LENGTH, `Reply cannot exceed ${MAX_REPLY_LENGTH} characters`),
});

export const hotelConfigSchema = z.object({
  bookingHotelId: z.string().trim().min(1, "Booking Hotel ID is required").max(100),
  username: z.string().trim().max(255).optional(),
  password: z.string().trim().max(500).optional(),
  environment: z.enum(["sandbox", "production"]).default("production"),
  apiBaseUrl: z.string().trim().url("Must be a valid URL").optional().or(z.literal("")),
  apiEnabled: z.boolean().optional(),
  autoSyncEnabled: z.boolean().optional(),
  reviewSyncEnabled: z.boolean().optional(),
  replyEnabled: z.boolean().optional(),
});

export const reviewFilterSchema = z.object({
  hotelId: z.string().optional(),
  score: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  country: z.string().optional(),
  language: z.string().optional(),
  replyStatus: z.enum(["all", "replied", "unreplied"]).optional(),
  search: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.string().optional(),
});

export const syncTriggerSchema = z.object({
  hotelId: z.string().optional(),
});

export type ReplyInput = z.infer<typeof replySchema>;
export type HotelConfigInput = z.infer<typeof hotelConfigSchema>;
export type ReviewFilterInput = z.infer<typeof reviewFilterSchema>;

export function isDuplicateReply(existingReplyText: string | null | undefined, newText: string): boolean {
  return !!existingReplyText && existingReplyText.trim() === newText.trim();
}

// Per Booking.com's Reply API docs: "You cannot respond to reviews which have
// a score but no written comments."
export function isScoreOnlyReview(positiveReview: string | null | undefined, negativeReview: string | null | undefined): boolean {
  return !positiveReview?.trim() && !negativeReview?.trim();
}
