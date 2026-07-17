import { prisma } from "../lib/prisma";
import { randomUUID } from "crypto";

export interface ReviewQrCode {
  id: string;
  label: string;
  channel: string; // "google" | "booking" | "tripadvisor" | ... | "custom"
  url: string;
  // True only for the Google review QR the system generates and keeps in
  // sync from the tenant's Place ID — permanent, not admin-deletable, see
  // ensureGoogleQr() in routes/reviewQr.ts.
  auto: boolean;
  createdAt: string;
  updatedAt: string;
}

// Stored the same way PropertyService stores the "properties" list — a
// single JSON blob per tenant under Settings(section="review_qr_codes") —
// since this is just a short admin-managed list, not something that needs
// its own relational table.
const SECTION = "review_qr_codes";

export class ReviewQrService {
  static async getAll(businessId: string): Promise<ReviewQrCode[]> {
    const row = await prisma.settings.findFirst({ where: { businessId, section: SECTION } });
    return row ? (JSON.parse(row.data) as ReviewQrCode[]) : [];
  }

  static async save(businessId: string, codes: ReviewQrCode[]): Promise<void> {
    const existing = await prisma.settings.findFirst({ where: { businessId, section: SECTION } });
    if (existing) {
      await prisma.settings.update({ where: { id: existing.id }, data: { data: JSON.stringify(codes) } });
    } else {
      await prisma.settings.create({ data: { businessId, section: SECTION, data: JSON.stringify(codes) } });
    }
  }

  static async create(businessId: string, input: { label: string; channel: string; url: string; auto?: boolean }): Promise<ReviewQrCode> {
    const codes = await ReviewQrService.getAll(businessId);
    const now = new Date().toISOString();
    const entry: ReviewQrCode = {
      id: randomUUID(),
      label: input.label,
      channel: input.channel,
      url: input.url,
      auto: input.auto ?? false,
      createdAt: now,
      updatedAt: now,
    };
    codes.push(entry);
    await ReviewQrService.save(businessId, codes);
    return entry;
  }

  static async update(businessId: string, id: string, input: Partial<{ label: string; channel: string; url: string }>): Promise<ReviewQrCode | null> {
    const codes = await ReviewQrService.getAll(businessId);
    const idx = codes.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    codes[idx] = { ...codes[idx], ...input, updatedAt: new Date().toISOString() };
    await ReviewQrService.save(businessId, codes);
    return codes[idx];
  }

  static async remove(businessId: string, id: string): Promise<boolean> {
    const codes = await ReviewQrService.getAll(businessId);
    const next = codes.filter((c) => c.id !== id);
    if (next.length === codes.length) return false;
    await ReviewQrService.save(businessId, next);
    return true;
  }
}
