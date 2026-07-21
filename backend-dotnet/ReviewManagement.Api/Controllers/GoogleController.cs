using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Controllers;

// Google Integration's connection setup (connect/disconnect/discover) is
// Super-Admin-managed only in this app — tenant users can view status/sync
// history and trigger a sync, but can't initiate/complete/disconnect the
// OAuth connection themselves. This mirrors the Node app's blockTenantWrite
// gate exactly (see backend/src/routes/google.ts) — there's deliberately no
// tenant-facing "Connect" button in frontend-static's Settings page either.
// Phase 1/2 don't implement the real OAuth exchange (no Google Cloud client
// configured yet), so sync is an honest stub, same pattern as
// ReviewsController.Sync.
[ApiController]
[Route("api/google")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class GoogleController : ControllerBase
{
    private readonly AppDbContext _db;

    public GoogleController(AppDbContext db)
    {
        _db = db;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    private static IActionResult ManagedBySuperAdmin() => new ObjectResult(ApiResponse<object?>.Fail(
        "Google Integration is managed by your Super Admin — contact them to connect, disconnect, or sync your Google Business Profile."))
    { StatusCode = 403 };

    private async Task<GoogleAuth> GetOrCreateGoogleAuthAsync(string businessId)
    {
        var auth = await _db.GoogleAuths.FirstOrDefaultAsync(a => a.BusinessId == businessId);
        if (auth == null)
        {
            auth = new GoogleAuth { Id = IdGen.NewId(), BusinessId = businessId };
            _db.GoogleAuths.Add(auth);
            await _db.SaveChangesAsync();
        }
        return auth;
    }

    private static bool IsPlaceholder(string? v) => string.IsNullOrEmpty(v) || v.Contains("your_") || v.Contains("your-");

    [HttpGet("auth-url")]
    public IActionResult AuthUrl() => ManagedBySuperAdmin();

    [HttpPost("callback")]
    public IActionResult Callback() => ManagedBySuperAdmin();

    [HttpPost("disconnect")]
    public IActionResult Disconnect() => ManagedBySuperAdmin();

    [HttpPost("discover")]
    public IActionResult Discover() => ManagedBySuperAdmin();

    [HttpGet("accounts")]
    public IActionResult Accounts() =>
        BadRequest(ApiResponse<object?>.Fail("Not authenticated with Google. Connect via OAuth first."));

    [HttpGet("locations")]
    public IActionResult Locations([FromQuery] string? accountId)
    {
        if (string.IsNullOrEmpty(accountId)) return BadRequest(ApiResponse<object?>.Fail("accountId query param required"));
        return BadRequest(ApiResponse<object?>.Fail("Not authenticated with Google."));
    }

    [HttpGet("status")]
    public async Task<IActionResult> Status()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var auth = await GetOrCreateGoogleAuthAsync(businessId);
        var totalReviews = await _db.Reviews.CountAsync(r => r.BusinessId == businessId);
        var lastSync = await _db.SyncLogs.Where(s => s.BusinessId == businessId && s.Status == "SUCCESS")
            .OrderByDescending(s => s.CompletedAt).FirstOrDefaultAsync();

        var business = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.PlaceId).FirstOrDefaultAsync();
        var globalRow = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "google");
        var globalData = globalRow != null ? JsonNode.Parse(globalRow.Data)?.AsObject() : null;

        var placeId = business ?? "";
        var accountId = auth.AccountId ?? "";
        var locationId = auth.LocationId ?? "";

        var businessConfigured = !IsPlaceholder(accountId) && !IsPlaceholder(locationId);

        string? setupStatus = null;
        if (auth.IsConnected && !businessConfigured)
            setupStatus = "OAuth connected but no Business Profile location found. " +
                "Visit business.google.com to claim your business, then click Discover Account.";

        return Ok(ApiResponse<object>.Ok(new
        {
            connected = auth.IsConnected,
            businessName = auth.AccountName,
            location = auth.LocationName,
            placeId,
            accountId = !IsPlaceholder(accountId) ? accountId : null,
            locationId = !IsPlaceholder(locationId) ? locationId : null,
            businessConfigured,
            setupStatus,
            totalReviews,
            lastSyncAt = lastSync?.CompletedAt,
            nextSync = auth.IsConnected ? DateTime.UtcNow.AddHours(1) : (DateTime?)null,
        }));
    }

    [HttpPost("sync")]
    public async Task<IActionResult> Sync()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        // Phase 1/2: no real Google API integration yet — honestly report 0
        // new reviews rather than fabricate data (same stance as
        // ReviewsController.Sync).
        var syncLog = new SyncLog
        {
            Id = IdGen.NewId(),
            BusinessId = businessId,
            Status = "SUCCESS",
            ReviewsSynced = 0,
            NewReviews = 0,
            UpdatedReviews = 0,
            CompletedAt = DateTime.UtcNow,
            Duration = 0,
            TriggeredBy = "manual",
        };
        _db.SyncLogs.Add(syncLog);
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(syncLog, "Google is not connected yet — configure it in Settings to sync real reviews."));
    }

    [HttpGet("sync-logs")]
    public async Task<IActionResult> SyncLogs([FromQuery] int limit = 20)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        limit = Math.Min(50, limit <= 0 ? 20 : limit);

        var logs = await _db.SyncLogs.Where(s => s.BusinessId == businessId)
            .OrderByDescending(s => s.StartedAt).Take(limit).ToListAsync();

        var normalized = logs.Select(log => new
        {
            log.Id,
            log.BusinessId,
            status = log.Status == "SUCCESS" ? "success" : log.Status == "FAILED" ? "failed" : "running",
            log.ReviewsSynced,
            log.NewReviews,
            log.UpdatedReviews,
            log.StartedAt,
            log.CompletedAt,
            log.Duration,
            log.TriggeredBy,
            error = ParseFirstError(log.Errors),
        });

        return Ok(ApiResponse<object>.Ok(normalized));
    }

    private static string? ParseFirstError(string? errors)
    {
        if (string.IsNullOrEmpty(errors)) return null;
        try { return System.Text.Json.JsonSerializer.Deserialize<List<string>>(errors)?.FirstOrDefault(); }
        catch { return null; }
    }
}
