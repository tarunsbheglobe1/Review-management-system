import { z } from "zod";

export const MAX_REPLY_LENGTH = 1000; // Airbnb docs: reviewee_response must be less than 1,000 characters

export const replySchema = z.object({
  text: z.string().trim().min(1, "Reply text is required").max(MAX_REPLY_LENGTH, `Reply cannot exceed ${MAX_REPLY_LENGTH} characters`),
});

export const SYNC_INTERVAL_MINUTES = [15, 30, 60, 360, 720, 1440] as const;

const syncIntervalField = z.coerce
  .number()
  .refine((v) => (SYNC_INTERVAL_MINUTES as readonly number[]).includes(v), {
    message: `Sync interval must be one of: ${SYNC_INTERVAL_MINUTES.join(", ")} minutes`,
  });

// Super Admin "Add Airbnb Property" — Tenant + Listing ID + the listing
// owner's own OAuth token (required on create, since Airbnb has no
// platform-wide auth fallback — see auth/airbnbAuth.ts).
export const createAirbnbPropertySchema = z.object({
  tenantId: z.string().trim().min(1, "Tenant is required"),
  propertyId: z.string().trim().min(1, "Listing ID is required").max(100),
  propertyName: z.string().trim().max(255).optional(),
  oauthToken: z.string().trim().min(1, "OAuth token is required"),
  autoSync: z.boolean().default(true),
  syncInterval: syncIntervalField.default(60),
  active: z.boolean().default(true),
});

// oauthToken left blank on edit means "keep the existing token" (masked-secret
// UX convention already used elsewhere in Global Settings).
export const updateAirbnbPropertySchema = z.object({
  propertyId: z.string().trim().min(1).max(100).optional(),
  propertyName: z.string().trim().min(1).max(255).optional(),
  oauthToken: z.string().trim().min(1).optional(),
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
export type CreateAirbnbPropertyInput = z.infer<typeof createAirbnbPropertySchema>;
export type UpdateAirbnbPropertyInput = z.infer<typeof updateAirbnbPropertySchema>;
export type ReviewFilterInput = z.infer<typeof reviewFilterSchema>;
