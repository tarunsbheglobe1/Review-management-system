import { z } from "zod";

export const MAX_REPLY_LENGTH = 4000;

export const replySchema = z.object({
  text: z.string().trim().min(1, "Reply text is required").max(MAX_REPLY_LENGTH, `Reply cannot exceed ${MAX_REPLY_LENGTH} characters`),
});

export const SYNC_INTERVAL_MINUTES = [15, 30, 60, 360, 720, 1440] as const;

const syncIntervalField = z.coerce
  .number()
  .refine((v) => (SYNC_INTERVAL_MINUTES as readonly number[]).includes(v), {
    message: `Sync interval must be one of: ${SYNC_INTERVAL_MINUTES.join(", ")} minutes`,
  });

// Super Admin "Add TripAdvisor Property" — only Tenant + Location ID are
// ever entered; everything else defaults (propertyName falls back to the
// tenant's business name).
export const createTripAdvisorPropertySchema = z.object({
  tenantId: z.string().trim().min(1, "Tenant is required"),
  propertyId: z.string().trim().min(1, "Location ID is required").max(100),
  propertyName: z.string().trim().max(255).optional(),
  reviewUrl: z.string().trim().url("Must be a valid URL").max(1000).optional().or(z.literal("")),
  autoSync: z.boolean().default(true),
  syncInterval: syncIntervalField.default(1440), // daily — matches the requested cadence; also keeps API usage low on TripAdvisor's pay-as-you-go Discover plan
  active: z.boolean().default(true),
});

export const updateTripAdvisorPropertySchema = z.object({
  propertyId: z.string().trim().min(1).max(100).optional(),
  propertyName: z.string().trim().min(1).max(255).optional(),
  reviewUrl: z.string().trim().url("Must be a valid URL").max(1000).optional().or(z.literal("")),
  autoSync: z.boolean().optional(),
  syncInterval: syncIntervalField.optional(),
  active: z.boolean().optional(),
});

export const reviewFilterSchema = z.object({
  hotelId: z.string().optional(),
  rating: z.string().optional(),
  replyStatus: z.enum(["all", "replied", "unreplied"]).optional(),
  search: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

export const syncTriggerSchema = z.object({
  hotelId: z.string().optional(),
});

export type ReplyInput = z.infer<typeof replySchema>;
export type CreateTripAdvisorPropertyInput = z.infer<typeof createTripAdvisorPropertySchema>;
export type UpdateTripAdvisorPropertyInput = z.infer<typeof updateTripAdvisorPropertySchema>;
export type ReviewFilterInput = z.infer<typeof reviewFilterSchema>;
