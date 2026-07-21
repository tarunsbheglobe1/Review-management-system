using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services;

// Ensures a super admin + a demo tenant (business + owner user) exist so
// login is testable on a freshly-created database, matching the Node app's
// seedSuperAdmin()/db:init behavior in spirit.
public static class DbSeeder
{
    public static async Task SeedAsync(AppDbContext db)
    {
        if (!db.SuperAdmins.Any())
        {
            db.SuperAdmins.Add(new SuperAdmin
            {
                Id = IdGen.NewId(),
                Email = "tarun@eglobe.com",
                Name = "Tarun",
                Password = BCrypt.Net.BCrypt.HashPassword("tarun123"),
                IsActive = true,
            });
        }

        if (!db.Plans.Any(p => p.Slug == "free"))
        {
            db.Plans.Add(new Plan
            {
                Id = IdGen.NewId(),
                Name = "Free",
                Slug = "free",
                Price = 0,
                Interval = "month",
                Features = "[\"Up to 50 reviews/mo\",\"1 location\",\"1 user\"]",
                ReviewLimit = 50,
                LocationLimit = 1,
                UserLimit = 1,
                IsActive = true,
            });
        }

        if (!db.Users.Any(u => u.Email == "admin@eglobe.com"))
        {
            var owner = new User
            {
                Id = IdGen.NewId(),
                Email = "admin@eglobe.com",
                Name = "Admin",
                // SUPER_ADMIN here is the tenant-level "role" flag admin.ts's
                // requireRole("SUPER_ADMIN") checks — unrelated to the separate
                // SuperAdmin table/console above — so the seeded demo user can
                // exercise the tenant Admin Panel page too.
                Role = "SUPER_ADMIN",
                Password = BCrypt.Net.BCrypt.HashPassword("admin123"),
                IsActive = true,
            };
            db.Users.Add(owner);

            var business = new Business
            {
                Id = IdGen.NewId(),
                Name = "eGlobe Demo Hotel",
                Slug = "eglobe-demo-hotel",
                OwnerId = owner.Id,
                IsActive = true,
                Plan = "trial",
                Status = "active",
                TrialEndsAt = DateTime.UtcNow.AddDays(14),
            };
            db.Businesses.Add(business);
            owner.BusinessId = business.Id;
        }

        await db.SaveChangesAsync();
    }
}
