/**
 * resetToCleanSlate.ts
 * ─────────────────────────────────────────────────────────────
 * Wipes ALL data (every tenant, review, user, super admin, audit
 * log, booking.com data, global settings) and recreates exactly
 * two accounts:
 *   - Super Admin:  tarun@eglobe.com / tarun123
 *   - Business owner: admin@eglobe.com / admin123 (owns a fresh
 *     default business so the tenant dashboard is usable)
 *
 * Usage:
 *   cd backend && npx tsx src/scripts/resetToCleanSlate.ts
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { TenantService } from "../services/TenantService";

const prisma = new PrismaClient({ log: ["warn", "error"] });

async function main() {
  console.log("\n eGlobe full reset — wiping all data...\n");
  await prisma.$connect();

  // Delete children before parents so this works regardless of DB-level cascade config.
  const deletions: Array<[string, () => Promise<{ count: number }>]> = [
    ["bookingcom_review_logs",      () => prisma.bookingComReviewLog.deleteMany()],
    ["bookingcom_reviews",          () => prisma.bookingComReview.deleteMany()],
    ["bookingcom_sync_logs",        () => prisma.bookingComSyncLog.deleteMany()],
    ["bookingcom_property_scores",  () => prisma.bookingComPropertyScore.deleteMany()],
    ["user_property_access",        () => prisma.userPropertyAccess.deleteMany()],
    ["bookingcom_hotel_configs",    () => prisma.bookingComHotelConfig.deleteMany()],
    ["audit_logs",                  () => prisma.auditLog.deleteMany()],
    ["user_sessions",               () => prisma.userSession.deleteMany()],
    ["webhooks",                    () => prisma.webhook.deleteMany()],
    ["scheduled_replies",           () => prisma.scheduledReply.deleteMany()],
    ["review_templates",            () => prisma.reviewTemplate.deleteMany()],
    ["invoices",                    () => prisma.invoice.deleteMany()],
    ["subscriptions",               () => prisma.subscription.deleteMany()],
    ["team_members",                () => prisma.teamMember.deleteMany()],
    ["teams",                       () => prisma.team.deleteMany()],
    ["google_accounts",             () => prisma.googleAccount.deleteMany()],
    ["business_locations",          () => prisma.businessLocation.deleteMany()],
    ["ai_reply_history",            () => prisma.aiReplyHistory.deleteMany()],
    ["review_replies",              () => prisma.reviewReply.deleteMany()],
    ["reviews",                     () => prisma.review.deleteMany()],
    ["notifications",               () => prisma.notification.deleteMany()],
    ["sync_logs",                   () => prisma.syncLog.deleteMany()],
    ["analytics_cache",             () => prisma.analyticsCache.deleteMany()],
    ["api_logs",                    () => prisma.apiLog.deleteMany()],
    ["google_auth",                 () => prisma.googleAuth.deleteMany()],
    ["tenant_api_configs",          () => prisma.tenantApiConfig.deleteMany()],
    ["tenant_modules",              () => prisma.tenantModule.deleteMany()],
    ["tenant_settings",             () => prisma.tenantSettings.deleteMany()],
    ["settings",                    () => prisma.settings.deleteMany()],
    ["business_info",               () => prisma.businessInfo.deleteMany()],
    ["businesses",                  () => prisma.business.deleteMany()],
    ["users",                       () => prisma.user.deleteMany()],
    ["global_settings",             () => prisma.globalSetting.deleteMany()],
    ["super_admin_audit_logs",      () => prisma.superAdminAuditLog.deleteMany()],
    ["super_admins",                () => prisma.superAdmin.deleteMany()],
  ];

  for (const [label, fn] of deletions) {
    const { count } = await fn();
    console.log(`  deleted ${String(count).padStart(4)}  ${label}`);
  }

  console.log("\n Recreating accounts...\n");

  const saPassword = await bcrypt.hash("tarun123", 12);
  const superAdmin = await prisma.superAdmin.create({
    data: { email: "tarun@eglobe.com", name: "Tarun", password: saPassword, isActive: true },
  });
  console.log(`  ✓ Super Admin created: ${superAdmin.email}`);

  const { business, owner } = await TenantService.createTenant({
    companyName: "My Business",
    ownerName:   "Admin",
    email:       "admin@eglobe.com",
    password:    "admin123",
  });
  console.log(`  ✓ Business created: ${business.name} (owner ${owner.email})`);

  console.log("\n✨ Clean slate ready.\n");
  console.log("────────────────────────────────────────────────────────");
  console.log("  Super Admin panel:  tarun@eglobe.com / tarun123");
  console.log("  Tenant login:       admin@eglobe.com / admin123");
  console.log("────────────────────────────────────────────────────────\n");
}

main()
  .catch((err) => {
    console.error("\n❌ Reset failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
