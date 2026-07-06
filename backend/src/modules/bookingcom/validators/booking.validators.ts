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

// Allowed "Auto Sync Interval" choices for the Super Admin "Add Property" flow —
// the scheduler tick checks each config's lastSyncAt against this value.
export const SYNC_INTERVAL_MINUTES = [15, 30, 60, 360, 720, 1440] as const;

const syncIntervalField = z.coerce
  .number()
  .refine((v) => (SYNC_INTERVAL_MINUTES as readonly number[]).includes(v), {
    message: `Sync interval must be one of: ${SYNC_INTERVAL_MINUTES.join(", ")} minutes`,
  });

// Super Admin "Add Booking.com Property" — creates a brand-new tenant property
// (via PropertyService) plus its Booking.com hotel config in one step.
// Only tenantId + hotelId are ever entered by the Super Admin — everything
// else defaults (propertyName falls back to the tenant's business name, and
// username/password are left unset so auth falls back to the platform-wide
// machine account configured in Global Settings, same as any hotel with no
// per-property override — see bookingAuth.ts's buildAuthHeader()).
export const createHotelPropertySchema = z.object({
  tenantId: z.string().trim().min(1, "Tenant is required"),
  hotelId: z.coerce
    .number({ invalid_type_error: "Hotel ID must be numeric" })
    .int("Hotel ID must be numeric")
    .positive("Hotel ID must be numeric")
    .transform(String),
  propertyName: z.string().trim().max(255).optional(),
  environment: z.enum(["sandbox", "production"]).default("production"),
  username: z.string().trim().max(255).optional(),
  password: z.string().trim().max(500).optional(),
  autoSync: z.boolean().default(true),
  syncInterval: syncIntervalField.default(30),
  active: z.boolean().default(true),
});

// Same shape, everything optional — password/hotelId omitted (or blank) means "unchanged".
export const updateHotelPropertySchema = z.object({
  tenantId: z.string().trim().min(1).optional(),
  propertyName: z.string().trim().min(1).max(255).optional(),
  hotelId: z.coerce.number().int().positive().transform(String).optional(),
  environment: z.enum(["sandbox", "production"]).optional(),
  username: z.string().trim().min(1).max(255).optional(),
  password: z.string().trim().min(1).max(500).optional(),
  autoSync: z.boolean().optional(),
  syncInterval: syncIntervalField.optional(),
  active: z.boolean().optional(),
});

export type CreateHotelPropertyInput = z.infer<typeof createHotelPropertySchema>;
export type UpdateHotelPropertyInput = z.infer<typeof updateHotelPropertySchema>;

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
  // false/omitted = "Sync Latest" (incremental, since last successful sync)
  // true = "Sync All" (full re-fetch of complete review history)
  full: z.boolean().optional(),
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
