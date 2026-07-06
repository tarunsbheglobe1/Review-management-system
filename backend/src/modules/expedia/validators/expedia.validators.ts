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

// Super Admin "Add Expedia Property" — only Tenant + Property ID are ever
// entered; everything else defaults (propertyName falls back to the tenant's
// business name, auth always uses the platform's Global Settings API key/secret).
export const createExpediaPropertySchema = z.object({
  tenantId: z.string().trim().min(1, "Tenant is required"),
  propertyId: z.coerce
    .number({ invalid_type_error: "Property ID must be numeric" })
    .int("Property ID must be numeric")
    .positive("Property ID must be numeric")
    .transform(String),
  propertyName: z.string().trim().max(255).optional(),
  autoSync: z.boolean().default(true),
  syncInterval: syncIntervalField.default(30),
  active: z.boolean().default(true),
});

export const updateExpediaPropertySchema = z.object({
  propertyId: z.coerce.number().int().positive().transform(String).optional(),
  propertyName: z.string().trim().min(1).max(255).optional(),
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
export type CreateExpediaPropertyInput = z.infer<typeof createExpediaPropertySchema>;
export type UpdateExpediaPropertyInput = z.infer<typeof updateExpediaPropertySchema>;
export type ReviewFilterInput = z.infer<typeof reviewFilterSchema>;
