using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;

namespace ReviewManagement.Api.Controllers;

// Phase 2 core console: Google is the only modeled review channel, so every
// per-channel breakdown here is Google + zeroed others (same pattern as
// AnalyticsController) — Booking.com/Expedia/Agoda/TripAdvisor sync and
// Stripe-backed revenue (Invoice) are both still out of scope.
[ApiController]
[Route("api/superadmin/dashboard")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminDashboardController : ControllerBase
{
    private readonly AppDbContext _db;

    public SuperAdminDashboardController(AppDbContext db)
    {
        _db = db;
    }

    private static object EmptyChannelCount() => new { total = 0, inRange = 0 };

    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] string? range)
    {
        var now = DateTime.UtcNow;
        var rangeKey = RangeKeys.IsRangeKey(range) ? range! : "7d";
        var (start, end) = RangeKeys.Resolve(rangeKey, now);

        var totalTenants = await _db.Businesses.CountAsync(b => b.DeletedAt == null);
        var activeTenants = await _db.Businesses.CountAsync(b => b.DeletedAt == null && b.Status == "active");
        var trialTenants = await _db.Businesses.CountAsync(b => b.DeletedAt == null && b.Status == "trial");
        var suspendedTenants = await _db.Businesses.CountAsync(b => b.DeletedAt == null && b.Status == "suspended");
        var expiredTenants = await _db.Businesses.CountAsync(b => b.DeletedAt == null && b.Status == "expired");
        var newTenantsInRange = await _db.Businesses.CountAsync(b => b.DeletedAt == null && b.CreatedAt >= start && b.CreatedAt < end);

        var totalUsers = await _db.Users.CountAsync(u => u.IsActive);
        var newUsersInRange = await _db.Users.CountAsync(u => u.CreatedAt >= start && u.CreatedAt < end);

        var totalGoogleReviews = await _db.Reviews.CountAsync();
        var googleReviewsInRange = await _db.Reviews.CountAsync(r => r.CreatedAt >= start && r.CreatedAt < end);

        var totalAiReplies = await _db.AiReplyHistories.CountAsync();
        var totalGoogleReplies = await _db.ReviewReplies.CountAsync();
        var googleRepliesInRange = await _db.ReviewReplies.CountAsync(r => r.CreatedAt >= start && r.CreatedAt < end);

        var recentTenants = await _db.Businesses.Where(b => b.DeletedAt == null)
            .OrderByDescending(b => b.CreatedAt).Take(10)
            .Select(b => new { b.Id, b.Name, b.Status, b.Plan, b.CreatedAt, b.Email, b.Country })
            .ToListAsync();

        var recentLogins = await _db.Users.Where(u => u.LastLogin != null)
            .OrderByDescending(u => u.LastLogin).Take(10)
            .Select(u => new { u.Id, u.Name, u.Email, u.LastLogin, u.BusinessId, u.Role })
            .ToListAsync();

        var dbStatus = await _db.Database.CanConnectAsync() ? "healthy" : "unhealthy";

        return Ok(ApiResponse<object>.Ok(new
        {
            range = new { key = rangeKey, label = RangeKeys.Labels[rangeKey], start = start.ToString("o"), end = end.ToString("o") },
            tenants = new
            {
                total = totalTenants, active = activeTenants, trial = trialTenants,
                suspended = suspendedTenants, expired = expiredTenants, newInRange = newTenantsInRange,
            },
            users = new { total = totalUsers, newInRange = newUsersInRange },
            reviews = new
            {
                total = totalGoogleReviews,
                inRange = googleReviewsInRange,
                channels = new
                {
                    google = new { total = totalGoogleReviews, inRange = googleReviewsInRange },
                    booking = EmptyChannelCount(),
                    expedia = EmptyChannelCount(),
                    agoda = EmptyChannelCount(),
                    tripadvisor = EmptyChannelCount(),
                },
            },
            ai = new { totalReplies = totalAiReplies },
            replies = new
            {
                total = totalGoogleReplies,
                inRange = googleRepliesInRange,
                channels = new
                {
                    google = new { total = totalGoogleReplies, inRange = googleRepliesInRange },
                    booking = EmptyChannelCount(),
                    expedia = EmptyChannelCount(),
                    agoda = EmptyChannelCount(),
                    tripadvisor = EmptyChannelCount(),
                },
            },
            revenue = new { total = 0.0, inRange = 0.0 },
            system = new { dbStatus, timestamp = now },
            recentTenants,
            recentLogins,
        }));
    }

    [HttpGet("activity")]
    public async Task<IActionResult> Activity()
    {
        var logs = await _db.SuperAdminAuditLogs.OrderByDescending(l => l.CreatedAt).Take(50).ToListAsync();
        var adminIds = logs.Select(l => l.SuperAdminId).Distinct().ToList();
        var admins = await _db.SuperAdmins.Where(a => adminIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => new { a.Name, a.Email });

        var data = logs.Select(l => new
        {
            l.Id,
            l.SuperAdminId,
            l.Action,
            l.EntityType,
            l.EntityId,
            l.Description,
            l.OldValues,
            l.NewValues,
            l.IpAddress,
            l.UserAgent,
            l.CreatedAt,
            superAdmin = admins.TryGetValue(l.SuperAdminId, out var a) ? a : null,
        });

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("system-health")]
    public async Task<IActionResult> SystemHealth()
    {
        var dbStart = DateTime.UtcNow;
        var dbHealthy = await _db.Database.CanConnectAsync();
        var dbLatency = (int)(DateTime.UtcNow - dbStart).TotalMilliseconds;

        var checks = new Dictionary<string, object>
        {
            ["database"] = dbHealthy ? new { status = "healthy", latencyMs = dbLatency } : new { status = "unhealthy", latencyMs = (int?)null } as object,
        };

        return Ok(ApiResponse<object>.Ok(new
        {
            overall = dbHealthy ? "healthy" : "degraded",
            checks,
            uptime = Environment.TickCount64 / 1000,
            memory = new { workingSetBytes = Environment.WorkingSet },
            timestamp = DateTime.UtcNow,
        }));
    }
}
