/**
 * Run once to create the Super Admin account.
 * Usage: npx ts-node src/scripts/seedSuperAdmin.ts
 * Or it runs automatically on first backend startup via startup.ts
 */

import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { logger } from "../utils/logger";

const DEFAULT_SA_EMAIL    = process.env.SA_EMAIL    || "superadmin@eglobe.com";
const DEFAULT_SA_PASSWORD = process.env.SA_PASSWORD || "SuperAdmin@2025!";
const DEFAULT_SA_NAME     = process.env.SA_NAME     || "Super Admin";

export async function seedSuperAdmin(): Promise<void> {
  try {
    const existing = await prisma.superAdmin.findUnique({ where: { email: DEFAULT_SA_EMAIL } });

    if (existing) {
      logger.info(`Super Admin already exists: ${DEFAULT_SA_EMAIL}`);
      return;
    }

    const hashed = await bcrypt.hash(DEFAULT_SA_PASSWORD, 12);

    await prisma.superAdmin.create({
      data: {
        email:    DEFAULT_SA_EMAIL,
        name:     DEFAULT_SA_NAME,
        password: hashed,
        isActive: true,
      },
    });

    logger.info(`✅ Super Admin created: ${DEFAULT_SA_EMAIL}`);
    logger.info(`   Password: ${DEFAULT_SA_PASSWORD}`);
    logger.info(`   IMPORTANT: Change this password immediately after first login!`);
  } catch (err) {
    logger.error("seedSuperAdmin failed:", String(err));
  }
}

// Standalone execution
if (require.main === module) {
  seedSuperAdmin()
    .then(() => { prisma.$disconnect(); process.exit(0); })
    .catch(err => { logger.error(err); prisma.$disconnect(); process.exit(1); });
}
