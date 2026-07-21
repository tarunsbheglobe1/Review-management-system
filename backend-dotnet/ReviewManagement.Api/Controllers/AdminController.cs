using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

public record UpdateUserRequest(bool? IsActive, string? Role);

// Every action here requires the tenant-level User.Role == "SUPER_ADMIN" —
// this is unrelated to the separate SuperAdmin console/table (see
// SuperAdminAuthController); it's the Node app's requireRole("SUPER_ADMIN")
// gate on the tenant Admin Panel page.
[ApiController]
[Route("api/admin")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class AdminController : ControllerBase
{
    private readonly AppDbContext _db;

    public AdminController(AppDbContext db)
    {
        _db = db;
    }

    private IActionResult? RequireSuperAdminRole()
    {
        if (User.GetRole() != "SUPER_ADMIN")
            return StatusCode(403, ApiResponse<object?>.Fail("Insufficient permissions"));
        return null;
    }

    [HttpGet("stats")]
    public async Task<IActionResult> Stats()
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;

        var totalUsers = await _db.Users.CountAsync(u => u.IsActive);
        var totalBusinesses = await _db.Businesses.CountAsync(b => b.DeletedAt == null);
        var totalReviews = await _db.Reviews.CountAsync();
        var subscriptions = await _db.Subscriptions.Where(s => s.Status == "active" && s.DeletedAt == null)
            .Include(s => s.Plan).ToListAsync();

        var mrr = subscriptions.Sum(s => s.Plan!.Interval == "year" ? s.Plan.Price / 12 : s.Plan.Price);

        return Ok(ApiResponse<object>.Ok(new
        {
            totalUsers,
            totalBusinesses,
            totalReviews,
            mrr = Math.Round(mrr * 100) / 100,
            activeSubscriptions = subscriptions.Count,
        }));
    }

    [HttpGet("users")]
    public async Task<IActionResult> Users([FromQuery] int page = 1, [FromQuery] int limit = 20, [FromQuery] string? search = null)
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;
        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var query = _db.Users.AsQueryable();
        if (!string.IsNullOrEmpty(search))
            query = query.Where(u => u.Name.Contains(search) || u.Email.Contains(search));

        var total = await query.CountAsync();
        var users = await query.OrderByDescending(u => u.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        return Ok(PagedApiResponse<object>.Ok(users, new PageMeta(page, limit, total, (int)Math.Ceiling((double)total / limit))));
    }

    [HttpPut("users/{id}")]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] UpdateUserRequest body)
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound(ApiResponse<object?>.Fail("User not found"));

        if (body.IsActive.HasValue) user.IsActive = body.IsActive.Value;
        if (!string.IsNullOrEmpty(body.Role)) user.Role = body.Role;
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(user));
    }

    [HttpGet("businesses")]
    public async Task<IActionResult> Businesses([FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;
        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var query = _db.Businesses.Where(b => b.DeletedAt == null);
        var total = await query.CountAsync();
        var businesses = await query.OrderByDescending(b => b.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        var ids = businesses.Select(b => b.Id).ToList();
        var subs = await _db.Subscriptions.Where(s => ids.Contains(s.BusinessId))
            .Include(s => s.Plan).OrderByDescending(s => s.CreatedAt).ToListAsync();

        var data = businesses.Select(b => new
        {
            b.Id, b.Name, b.Slug, b.Industry, b.OwnerId, b.LogoUrl, b.IsActive, b.Plan, b.Status,
            b.CreatedAt, b.UpdatedAt,
            subscriptions = subs.Where(s => s.BusinessId == b.Id).Take(1),
        });

        return Ok(PagedApiResponse<object>.Ok(data, new PageMeta(page, limit, total, (int)Math.Ceiling((double)total / limit))));
    }

    [HttpGet("subscriptions")]
    public async Task<IActionResult> Subscriptions([FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;
        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var query = _db.Subscriptions.Where(s => s.DeletedAt == null);
        var total = await query.CountAsync();
        var subscriptions = await query.Include(s => s.Plan).OrderByDescending(s => s.CreatedAt)
            .Skip((page - 1) * limit).Take(limit).ToListAsync();

        var businessIds = subscriptions.Select(s => s.BusinessId).Distinct().ToList();
        var businesses = await _db.Businesses.Where(b => businessIds.Contains(b.Id)).ToListAsync();

        var data = subscriptions.Select(s => new
        {
            s.Id, s.BusinessId, s.PlanId, s.Status, s.TrialEndsAt, s.CurrentPeriodStart, s.CurrentPeriodEnd,
            s.CreatedAt, s.UpdatedAt,
            plan = s.Plan,
            business = businesses.FirstOrDefault(b => b.Id == s.BusinessId),
        });

        return Ok(PagedApiResponse<object>.Ok(data, new PageMeta(page, limit, total, (int)Math.Ceiling((double)total / limit))));
    }

    [HttpGet("queue-stats")]
    public IActionResult QueueStats()
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;
        return Ok(ApiResponse<object>.Ok(new
        {
            queues = new[] { "review-sync", "email", "notification", "ai-reply" },
            note = "Queue statistics require Redis. Start Redis to see live stats.",
        }));
    }

    [HttpGet("audit-logs")]
    public async Task<IActionResult> AuditLogs([FromQuery] int page = 1, [FromQuery] int limit = 50)
    {
        var guard = RequireSuperAdminRole(); if (guard != null) return guard;
        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var total = await _db.AuditLogs.CountAsync();
        var logs = await _db.AuditLogs.OrderByDescending(l => l.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        return Ok(PagedApiResponse<object>.Ok(logs, new PageMeta(page, limit, total, (int)Math.Ceiling((double)total / limit))));
    }
}
