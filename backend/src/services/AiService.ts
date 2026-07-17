import { prisma } from "../lib/prisma";
import { logger } from "../utils/logger";
import { PropertyService } from "./PropertyService";
import { Channel } from "./UnifiedReviewAnalytics";

interface AiConfig {
  provider: "openai" | "nvidia_nim";
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  defaultTone: string;
  autoReply: boolean;
}

// Every tone/channel shares this one table. Replies always open with "Dear
// Guest," rather than a name — reviewer names are unreliable or absent on
// several OTAs (e.g. TripAdvisor exposes only an auto-generated Terra
// username, not a real name), so using a real name on some channels and not
// others would make replies look inconsistent across platforms.
const TEMPLATES: Record<string, (d: { rating: number; businessName: string }) => string> = {
  professional: ({ rating, businessName }) =>
    rating >= 4
      ? `Dear Guest,\n\nThank you sincerely for your wonderful review of ${businessName}. We are truly delighted that your experience exceeded your expectations. Your kind words will be shared with our entire team.\n\nWe look forward to welcoming you back very soon.\n\nWarm regards,\nManagement, ${businessName}`
      : `Dear Guest,\n\nThank you for sharing your feedback. We sincerely apologize that your experience at ${businessName} did not meet our high standards. We have immediately addressed your concerns with our team.\n\nWe would appreciate the opportunity to make this right — please contact our Guest Relations team.\n\nSincerely,\nManagement, ${businessName}`,

  friendly: ({ rating, businessName }) =>
    rating >= 4
      ? `Dear Guest,\n\nThank you so much for this amazing review! We're thrilled you had such a fantastic experience at ${businessName}! We'll share your kind words with the whole team!\n\nCan't wait to see you again!\n\nWith love, The ${businessName} Family`
      : `Dear Guest,\n\nWe're really sorry your stay didn't go as it should have. Thank you for letting us know — we've already talked with our team and are making changes right away.\n\nWould you give us another chance? We'd love to make it up to you!`,

  luxury: ({ rating, businessName }) =>
    rating >= 4
      ? `Dear Guest,\n\nIt is with the deepest gratitude that we acknowledge your gracious review of ${businessName}. Your discerning recognition of our unwavering commitment to luxury hospitality is the highest honour we could receive.\n\nWe look forward with great anticipation to welcoming you once more.\n\nWith the warmest regards,\n${businessName}`
      : `Dear Guest,\n\nWe are profoundly sorry that your visit to ${businessName} did not reflect the extraordinary standards of excellence that define our legacy. We respectfully request the privilege of speaking with you personally to restore your faith in our service.\n\nWith sincere apologies,\n${businessName}`,

  hospitality: ({ rating, businessName }) =>
    rating >= 4
      ? `Dear Guest,\n\nThank you from the bottom of our hearts for your lovely review! At ${businessName}, creating memorable experiences is our greatest passion. Knowing we achieved this for you brings immense joy to our entire team.\n\nWe are looking forward to your next visit!\n\nWith warm hospitality,\nThe Team at ${businessName}`
      : `Dear Guest,\n\nThank you for your honest feedback. In hospitality, every guest experience is personal and your comfort is our greatest responsibility. We are sorry we fell short and have taken immediate steps to address your concerns.\n\nWith sincere regards,\nThe Team at ${businessName}`,

  empathetic: ({ rating, businessName }) =>
    rating >= 4
      ? `Dear Guest,\n\nThank you for sharing your experience. Reading your review genuinely moved our team at ${businessName}. We pour our hearts into every guest's stay, and knowing we succeeded for you is incredibly rewarding.\n\nWith heartfelt gratitude,\n${businessName}`
      : `Dear Guest,\n\nThank you sincerely for taking the time to share your experience. We understand how disappointing it must have been, and your feelings are completely valid. We have listened carefully and are taking concrete steps to address every point.\n\nWith understanding and care,\n${businessName}`,

  formal: ({ rating, businessName }) =>
    rating >= 4
      ? `Dear Guest,\n\nWe acknowledge receipt of your review and wish to extend our sincere gratitude for your positive assessment of ${businessName}. Your feedback has been communicated to the relevant departments.\n\nYours faithfully,\nGuest Relations Department\n${businessName}`
      : `Dear Guest,\n\nWe acknowledge receipt of your review and formally address the concerns raised regarding ${businessName}. We sincerely regret the inconvenience caused and confirm the matters are being investigated with appropriate urgency.\n\nYours sincerely,\nGuest Relations Department\n${businessName}`,
};

// Display name for each OTA/channel used in the AI prompt so the model knows
// which platform it's replying on — every channel still runs through this
// exact same function, only the label text differs.
const CHANNEL_LABELS: Record<Channel, string> = {
  google:       "Google",
  booking:      "Booking.com",
  expedia:      "Expedia",
  agoda:        "Agoda",
  tripadvisor:  "TripAdvisor",
  airbnb:       "Airbnb",
};

// Safety net for the AI path: templates always start correctly by
// construction, but a model can still drift, so force "Dear Guest," as the
// opening line no matter what greeting (if any) it produced.
function enforceDearGuestOpening(reply: string): string {
  const trimmed = reply.trim();
  if (/^dear guest\b/i.test(trimmed)) return trimmed;

  const salutationLine = /^(dear|hi|hello|hey)\b[^\n]*\n+/i;
  if (salutationLine.test(trimmed)) {
    return trimmed.replace(salutationLine, "Dear Guest,\n\n");
  }
  return `Dear Guest,\n\n${trimmed}`;
}

export class AiService {
  static async getConfig(businessId: string): Promise<AiConfig> {
    const row = await prisma.settings.findFirst({ where: { businessId, section: "openai" } });
    const s: Record<string, string> = row ? (JSON.parse(row.data) as Record<string, string>) : {};

    const provider = (s.provider as "openai" | "nvidia_nim") || "openai";

    const apiKey = provider === "nvidia_nim"
      ? (s.nimApiKey || "")
      : (s.apiKey && !s.apiKey.includes("***") ? s.apiKey : process.env.OPENAI_API_KEY || "");

    const model = provider === "nvidia_nim"
      ? (s.nimModel || "nvidia/llama-3.3-nemotron-super-49b-v1")
      : (s.model || process.env.OPENAI_MODEL || "gpt-4o-mini");

    return {
      provider,
      apiKey,
      model,
      temperature: parseFloat(s.temperature || "0.7"),
      maxTokens: parseInt(s.maxTokens || "400"),
      defaultTone: s.defaultTone || "professional",
      autoReply: s.autoReply === "true" || s.autoReply === true as unknown as string,
    };
  }

  static async generateReply(businessId: string, params: {
    reviewText: string;
    rating: number;
    reviewerName: string;
    tone: string;
    businessName: string;
    businessContext?: string;
    instructions?: string;
    channel?: Channel;
  }): Promise<{ reply: string; model: string; tokensUsed?: number; source: string }> {
    const config = await this.getConfig(businessId);
    const { reviewText, rating, tone, businessName, businessContext, instructions, channel } = params;
    const channelLabel = CHANNEL_LABELS[channel ?? "google"];

    if (config.apiKey && config.apiKey !== "your_openai_api_key" && !config.apiKey.includes("placeholder")) {
      try {
        const { default: OpenAI } = await import("openai");

        const clientOptions: { apiKey: string; baseURL?: string } = { apiKey: config.apiKey };
        if (config.provider === "nvidia_nim") {
          clientOptions.baseURL = "https://integrate.api.nvidia.com/v1";
        }

        const client = new OpenAI(clientOptions);

        const contextBlock = businessContext
          ? `\n\nBusiness Profile:\n${businessContext}`
          : `\n\nBusiness: ${businessName}`;

        // Read manager/instructions from the active property, fall back to the operator profile
        let profileData: Record<string, string> = {};
        try {
          const activeId = await PropertyService.getActiveId(businessId);
          if (activeId) {
            const props = await PropertyService.getAll(businessId);
            const active = props.find((p) => p.id === activeId);
            if (active) profileData = active as unknown as Record<string, string>;
          }
        } catch { /* ignore */ }
        if (!profileData.managerName) {
          const bizRow = await prisma.settings.findFirst({ where: { businessId, section: "business" } });
          profileData = bizRow ? (JSON.parse(bizRow.data) as Record<string, string>) : {};
        }
        const customInstructions = profileData.aiInstructions ? `\n\nOperator instructions: ${profileData.aiInstructions}` : "";
        const signerLine = profileData.managerName ? `Sign the reply as "${profileData.managerName}, ${profileData.managerTitle || "Management"}".` : "Sign as Management.";

        // Same generation function for every OTA — only the platform label
        // in the prompt changes. The greeting is always forced to "Dear
        // Guest," (never a name) since reviewer names are unreliable or
        // outright fake usernames on some channels (e.g. TripAdvisor), and
        // replies should look identical in style across every channel.
        const systemPrompt = `You are writing a ${tone} reply to a ${channelLabel} review on behalf of ${businessName}.${contextBlock}${customInstructions}\n\nCRITICAL: The business name is "${businessName}". NEVER use placeholder text like "[Your Hotel Name]", "[Business Name]", "[Hotel Name]", "[Property Name]", or any bracketed placeholder in your reply. Always use the exact business name provided.\n\nCRITICAL: Always begin the reply with the exact greeting "Dear Guest," on its own line. Never use the reviewer's name or username under any circumstances, even if one is mentioned in the review text.\n\nInstructions: Write a reply to the ${rating}-star ${channelLabel} review below. Be genuine and specific to the review content. Keep it 100-200 words. ${signerLine}${instructions ? ` Additional: ${instructions}` : ""}\n\nReply only with the response text — no preamble, no labels.`;

        const completion = await client.chat.completions.create({
          model:       config.model,
          messages:    [
            { role: "system", content: systemPrompt },
            { role: "user",   content: `Review: "${reviewText}"` },
          ],
          temperature: config.temperature,
          max_tokens:  config.maxTokens,
        });

        const reply = enforceDearGuestOpening(completion.choices[0]?.message?.content?.trim() || "");
        return {
          reply,
          model:      completion.model,
          tokensUsed: completion.usage?.total_tokens,
          source:     config.provider === "nvidia_nim" ? "nvidia_nim" : "openai",
        };
      } catch (err) {
        logger.warn(`${config.provider} AI call failed, falling back to template:`, String(err));
      }
    }

    return {
      reply:  (TEMPLATES[tone] || TEMPLATES.professional)({ rating, businessName }),
      model:  "template",
      source: "template",
    };
  }

  /** Build a rich business context string from the operator profile settings */
  static async buildBusinessContext(businessId: string): Promise<{ businessName: string; context: string }> {
    // Try active property first, then fall back to the operator profile
    let biz: Record<string, string> = {};
    try {
      const activeId = await PropertyService.getActiveId(businessId);
      if (activeId) {
        const props = await PropertyService.getAll(businessId);
        const active = props.find((p) => p.id === activeId);
        if (active) biz = active as unknown as Record<string, string>;
      }
    } catch { /* ignore, fall through */ }

    if (!biz.name) {
      const bizRow = await prisma.settings.findFirst({ where: { businessId, section: "business" } });
      biz = bizRow ? (JSON.parse(bizRow.data) as Record<string, string>) : {};
    }

    const businessName = biz.name || "our business";
    const parts: string[] = [];

    if (biz.name)           parts.push(`Property: ${biz.name}`);
    if (biz.propertyType)   parts.push(`Type: ${biz.propertyType.replace(/_/g, " ")}`);
    if (biz.starRating)     parts.push(`Rating: ${biz.starRating}-star`);
    if (biz.tagline)        parts.push(`Tagline: "${biz.tagline}"`);
    if (biz.yearEstablished)parts.push(`Established: ${biz.yearEstablished}`);
    if (biz.totalRooms)     parts.push(`Capacity: ${biz.totalRooms} rooms`);

    const locationParts = [biz.city, biz.state, biz.country].filter(Boolean);
    if (locationParts.length) parts.push(`Location: ${locationParts.join(", ")}`);

    if (biz.phone)    parts.push(`Phone: ${biz.phone}`);
    if (biz.email)    parts.push(`Email: ${biz.email}`);
    if (biz.website)  parts.push(`Website: ${biz.website}`);
    if (biz.whatsapp) parts.push(`WhatsApp: ${biz.whatsapp}`);
    if (biz.checkIn || biz.checkOut) {
      parts.push(`Check-in: ${biz.checkIn || "14:00"}, Check-out: ${biz.checkOut || "12:00"}`);
    }

    if (biz.description)  parts.push(`About: ${biz.description}`);
    if (biz.uniquePoints) parts.push(`Highlights: ${biz.uniquePoints}`);
    if (biz.awards)       parts.push(`Awards: ${biz.awards}`);

    try {
      const amenities = JSON.parse(biz.amenities || "{}") as Record<string, boolean>;
      const activeAmenities = Object.entries(amenities)
        .filter(([, v]) => v)
        .map(([k]) => k.replace(/([A-Z])/g, " $1").trim());
      if (activeAmenities.length) parts.push(`Amenities: ${activeAmenities.join(", ")}`);
    } catch { /* ignore */ }

    try {
      const languages = JSON.parse(biz.languages || '["English"]') as string[];
      if (languages.length) parts.push(`Languages: ${languages.join(", ")}`);
    } catch { /* ignore */ }

    if (biz.managerName)  parts.push(`Manager: ${biz.managerName}${biz.managerTitle ? `, ${biz.managerTitle}` : ""}`);

    return { businessName, context: parts.join("\n") };
  }

  /**
   * Fire-and-forget auto-generation for newly synced reviews — channel-agnostic
   * (Google, Booking.com, Expedia all call this the same way). `reviewId` is
   * whichever channel's own review row id; AiReplyHistory.reviewId is a plain
   * polymorphic column (no DB relation) precisely so this works across tables.
   */
  static async autoGenerateForReview(
    businessId: string,
    reviewId: string,
    reviewText: string,
    rating: number,
    reviewerName: string,
    options: { channel?: Channel; alreadyReplied?: boolean } = {},
  ): Promise<void> {
    const channel = options.channel ?? "google";
    try {
      const config = await this.getConfig(businessId);
      if (!config.autoReply) return;

      if (options.alreadyReplied) return;

      // Only Google reviews have a separate ReviewReply table — Booking.com/
      // Expedia track "replied" directly on their own review row, and callers
      // for those channels pass `alreadyReplied` explicitly instead.
      if (channel === "google") {
        const existingReply = await prisma.reviewReply.findUnique({ where: { reviewId } });
        if (existingReply) return;
      }

      // Skip if AI suggestion was already generated in the last hour
      const recent = await prisma.aiReplyHistory.findFirst({
        where:   { reviewId, businessId, channel },
        orderBy: { createdAt: "desc" },
      });
      if (recent && recent.createdAt > new Date(Date.now() - 60 * 60 * 1000)) return;

      const { businessName, context } = await this.buildBusinessContext(businessId);

      const result = await this.generateReply(businessId, {
        reviewText,
        rating,
        reviewerName,
        tone:            config.defaultTone,
        businessName,
        businessContext: context,
        channel,
      });

      await prisma.aiReplyHistory.create({
        data: {
          businessId,
          reviewId,
          channel,
          generatedReply: result.reply,
          tone:           config.defaultTone,
          model:          result.model,
          tokensUsed:     result.tokensUsed,
          wasUsed:        false,
        },
      });

      logger.info(`Auto-generated AI reply for ${channel} review ${reviewId} via ${result.source}`);
    } catch (err) {
      logger.warn(`Auto-reply generation failed for ${channel} review ${reviewId}:`, String(err));
    }
  }
}
