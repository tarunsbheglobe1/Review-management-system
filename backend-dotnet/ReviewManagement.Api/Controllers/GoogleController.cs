using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;
using ReviewManagement.Api.Services.Google;

namespace ReviewManagement.Api.Controllers;

public record GoogleCallbackRequest(string Code, string? RedirectUri);

// Real Google OAuth (Business Profile API) + Places API fallback — see
// GoogleOAuthService for the actual HTTP calls. Connect/disconnect/discover
// are gated to OWNER/ADMIN (same tier as Booking.com's WriteRoles) rather
// than blocked outright, since the Node app's "Super Admin manages this"
// design never actually had a working connect action anywhere (superadmin
// console was read-only status, tenant routes were 403-only) — nobody could
// complete the OAuth handshake. Discover still refuses to guess a random
// location when the tenant's Place ID doesn't match (see SyncReviewsAsync).
[ApiController]
[Route("api/google")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class GoogleController : ControllerBase
{
    private static readonly string[] WriteRoles = { "OWNER", "ADMIN" };

    private readonly AppDbContext _db;
    private readonly GoogleOAuthService _google;
    private readonly JwtService _jwt;
    private readonly IConfiguration _config;

    public GoogleController(AppDbContext db, GoogleOAuthService google, JwtService jwt, IConfiguration config)
    {
        _db = db;
        _google = google;
        _jwt = jwt;
        _config = config;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    private IActionResult? RequireWriteRole()
    {
        var role = User.GetRole();
        if (role == null || !WriteRoles.Contains(role))
            return StatusCode(403, ApiResponse<object?>.Fail("Only the business owner or an admin can manage the Google connection."));
        return null;
    }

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

    private string DefaultRedirectUri()
    {
        var configured = _config["Google:RedirectUri"];
        if (!string.IsNullOrEmpty(configured)) return configured;
        return $"{Request.Scheme}://{Request.Host}/api/google/callback";
    }

    [HttpGet("auth-url")]
    public async Task<IActionResult> AuthUrl([FromQuery] string? redirect_uri)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var role = RequireWriteRole(); if (role != null) return role;

        var redirectUri = !string.IsNullOrEmpty(redirect_uri) ? redirect_uri : DefaultRedirectUri();
        var state = _jwt.SignOAuthState(businessId);
        var authUrl = await _google.BuildAuthUrlAsync(redirectUri, state);
        var creds = await _google.GetCredentialsAsync(businessId);

        return Ok(ApiResponse<object>.Ok(new { url = authUrl, configured = !string.IsNullOrEmpty(creds.ClientId) && !string.IsNullOrEmpty(creds.ClientSecret) }));
    }

    // Google's browser redirect — public, no auth. Must not require the
    // Tenant scheme since Google calls this directly with no bearer token.
    [HttpGet("callback")]
    [AllowAnonymous]
    public async Task<IActionResult> CallbackRedirect([FromQuery] string? code, [FromQuery] string? error, [FromQuery] string? state)
    {
        if (!string.IsNullOrEmpty(error))
            return Redirect($"/settings.html?error={Uri.EscapeDataString(error)}");
        if (string.IsNullOrEmpty(code))
            return Redirect("/settings.html?error=no_code");

        var businessId = _jwt.VerifyOAuthState(state);
        if (string.IsNullOrEmpty(businessId))
            return Redirect($"/settings.html?error={Uri.EscapeDataString("Session expired — please click Connect Google again.")}");

        var redirectUri = DefaultRedirectUri();
        try
        {
            var tokens = await _google.ExchangeCodeAsync(code, redirectUri);
            var creds = await _google.GetCredentialsAsync(businessId);

            var auth = await GetOrCreateGoogleAuthAsync(businessId);
            auth.AccessToken = tokens.AccessToken;
            auth.RefreshToken = tokens.RefreshToken;
            auth.ExpiresAt = DateTime.UtcNow.AddSeconds(tokens.ExpiresIn);
            auth.IsConnected = true;
            auth.AccountId = !string.IsNullOrEmpty(creds.AccountId) ? creds.AccountId : auth.AccountId;
            auth.LocationId = !string.IsNullOrEmpty(creds.LocationId) ? creds.LocationId : auth.LocationId;
            await _db.SaveChangesAsync();

            return Redirect("/settings.html?connected=true");
        }
        catch (Exception err)
        {
            return Redirect($"/settings.html?error={Uri.EscapeDataString(err.Message)}");
        }
    }

    // Alternative: frontend can POST the code instead of using the redirect flow.
    [HttpPost("callback")]
    public async Task<IActionResult> Callback([FromBody] GoogleCallbackRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var role = RequireWriteRole(); if (role != null) return role;

        if (string.IsNullOrEmpty(body.Code)) return BadRequest(ApiResponse<object?>.Fail("Authorization code required"));

        var redirectUri = !string.IsNullOrEmpty(body.RedirectUri) ? body.RedirectUri : DefaultRedirectUri();

        try
        {
            var tokens = await _google.ExchangeCodeAsync(body.Code, redirectUri);
            var creds = await _google.GetCredentialsAsync(businessId);

            var auth = await GetOrCreateGoogleAuthAsync(businessId);
            auth.AccessToken = tokens.AccessToken;
            auth.RefreshToken = tokens.RefreshToken;
            auth.ExpiresAt = DateTime.UtcNow.AddSeconds(tokens.ExpiresIn);
            auth.IsConnected = true;
            auth.AccountId = !string.IsNullOrEmpty(creds.AccountId) ? creds.AccountId : auth.AccountId;
            auth.LocationId = !string.IsNullOrEmpty(creds.LocationId) ? creds.LocationId : auth.LocationId;
            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.Ok(new { isConnected = true, connectedAt = DateTime.UtcNow }, "Google account connected successfully"));
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    [HttpPost("disconnect")]
    public async Task<IActionResult> Disconnect()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var role = RequireWriteRole(); if (role != null) return role;

        var auth = await GetOrCreateGoogleAuthAsync(businessId);
        auth.IsConnected = false;
        auth.AccessToken = null;
        auth.RefreshToken = null;
        auth.ExpiresAt = null;
        await _db.SaveChangesAsync();

        return Ok(ApiResponse.Ok("Google account disconnected"));
    }

    [HttpGet("accounts")]
    public async Task<IActionResult> Accounts()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var accessToken = await _google.GetValidAccessTokenAsync(businessId);
        if (accessToken == null) return BadRequest(ApiResponse<object?>.Fail("Not authenticated with Google. Connect via OAuth first."));

        try
        {
            var accounts = await _google.FetchAccountsAsync(accessToken);
            return Ok(ApiResponse<object>.Ok(accounts));
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    [HttpGet("locations")]
    public async Task<IActionResult> Locations([FromQuery] string? accountId)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (string.IsNullOrEmpty(accountId)) return BadRequest(ApiResponse<object?>.Fail("accountId query param required"));

        var accessToken = await _google.GetValidAccessTokenAsync(businessId);
        if (accessToken == null) return BadRequest(ApiResponse<object?>.Fail("Not authenticated with Google."));

        try
        {
            var locations = await _google.FetchLocationsAsync(accountId, accessToken);
            return Ok(ApiResponse<object>.Ok(locations));
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    [HttpPost("discover")]
    public async Task<IActionResult> Discover()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var role = RequireWriteRole(); if (role != null) return role;

        var accessToken = await _google.GetValidAccessTokenAsync(businessId);
        if (accessToken == null) return BadRequest(ApiResponse<object?>.Fail("Not authenticated with Google. Connect via OAuth first."));

        List<GoogleAccountInfo> accounts;
        try { accounts = await _google.FetchAccountsAsync(accessToken); }
        catch (Exception err) { return BadRequest(ApiResponse<object?>.Fail(err.Message)); }

        if (accounts.Count == 0)
            return NotFound(ApiResponse<object?>.Fail("No Google Business accounts found. Sign in to business.google.com with the same Google account and create or claim your business listing."));

        var creds = await _google.GetCredentialsAsync(businessId);
        var configuredPlaceId = creds.PlaceId;

        string foundAccountId = "";
        string foundAccountName = "";
        List<GoogleLocationInfo> locations = new();
        GoogleLocationInfo? matchedLocation = null;
        var anyLocationsFound = false;

        foreach (var account in accounts)
        {
            var locs = await _google.FetchLocationsAsync(account.Name, accessToken);
            if (locs.Count == 0) continue;
            anyLocationsFound = true;

            if (!string.IsNullOrEmpty(configuredPlaceId))
            {
                var match = locs.FirstOrDefault(l => l.PlaceId == configuredPlaceId);
                if (match != null)
                {
                    foundAccountId = account.Name;
                    foundAccountName = string.IsNullOrEmpty(account.AccountName) ? account.Name : account.AccountName;
                    locations = locs;
                    matchedLocation = match;
                    break;
                }
                continue;
            }

            if (string.IsNullOrEmpty(foundAccountId))
            {
                foundAccountId = account.Name;
                foundAccountName = string.IsNullOrEmpty(account.AccountName) ? account.Name : account.AccountName;
                locations = locs;
            }
        }

        if (!anyLocationsFound)
        {
            var accountList = string.Join(", ", accounts.Select(a => string.IsNullOrEmpty(a.AccountName) ? a.Name : a.AccountName));
            return NotFound(ApiResponse<object?>.Fail(
                $"No business locations found across {accounts.Count} account(s): {accountList}. " +
                "Make sure the Google Business Profile API is enabled in your Google Cloud Console project, then try again."));
        }

        if (!string.IsNullOrEmpty(configuredPlaceId) && matchedLocation == null)
        {
            return NotFound(ApiResponse<object?>.Fail(
                $"None of the {accounts.Count} connected Google account(s)/locations have a listing matching this tenant's configured Place ID ({configuredPlaceId}). " +
                "This Google login manages many hotels — refusing to auto-pick a random one. Double-check the Place ID in Settings, or confirm the correct listing is shared with this Google account."));
        }

        var bestLocation = matchedLocation ?? locations[0];
        var parts = bestLocation.Name.Split('/');
        var locationId = string.Join("/", parts.TakeLast(2));

        var auth = await GetOrCreateGoogleAuthAsync(businessId);
        auth.AccountId = foundAccountId;
        auth.LocationId = locationId;
        auth.AccountName = foundAccountName;
        auth.LocationName = bestLocation.Title ?? bestLocation.LocationName ?? locationId;
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(new
        {
            accountId = foundAccountId,
            locationId,
            accountName = foundAccountName,
            locationTitle = bestLocation.Title ?? bestLocation.LocationName ?? locationId,
            matchedByPlaceId = matchedLocation != null,
            allAccounts = accounts,
            allLocations = locations,
        }, $"Auto-configured: {foundAccountName} → {bestLocation.Title ?? locationId}{(matchedLocation != null ? " (matched by Place ID)" : "")}"));
    }

    [HttpGet("status")]
    public async Task<IActionResult> Status()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var auth = await GetOrCreateGoogleAuthAsync(businessId);
        var totalReviews = await _db.Reviews.CountAsync(r => r.BusinessId == businessId);
        var lastSync = await _db.SyncLogs.Where(s => s.BusinessId == businessId && s.Status == "SUCCESS")
            .OrderByDescending(s => s.CompletedAt).FirstOrDefaultAsync();

        var creds = await _google.GetCredentialsAsync(businessId);
        var businessConfigured = !IsPlaceholder(creds.AccountId) && !IsPlaceholder(creds.LocationId);

        string? setupStatus = null;
        if (auth.IsConnected && !businessConfigured)
            setupStatus = "OAuth connected but no Business Profile location found. " +
                "Visit business.google.com to claim your business, then click Discover Account.";

        return Ok(ApiResponse<object>.Ok(new
        {
            connected = auth.IsConnected,
            businessName = auth.AccountName,
            location = auth.LocationName,
            placeId = creds.PlaceId,
            accountId = !IsPlaceholder(creds.AccountId) ? creds.AccountId : null,
            locationId = !IsPlaceholder(creds.LocationId) ? creds.LocationId : null,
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

        var start = DateTime.UtcNow;
        var syncLog = new SyncLog { Id = IdGen.NewId(), BusinessId = businessId, Status = "IN_PROGRESS", TriggeredBy = "manual" };
        _db.SyncLogs.Add(syncLog);
        await _db.SaveChangesAsync();

        try
        {
            var result = await _google.SyncReviewsAsync(businessId);
            var duration = (DateTime.UtcNow - start).TotalSeconds;

            syncLog.Status = result.TotalSynced > 0 || result.Error == null ? "SUCCESS" : "FAILED";
            syncLog.ReviewsSynced = result.TotalSynced;
            syncLog.NewReviews = result.NewReviews;
            syncLog.UpdatedReviews = result.UpdatedReviews;
            syncLog.CompletedAt = DateTime.UtcNow;
            syncLog.Duration = duration;
            syncLog.Errors = result.Error != null ? System.Text.Json.JsonSerializer.Serialize(new[] { result.Error }) : null;
            await _db.SaveChangesAsync();

            if (result.NewReviews > 0)
            {
                _db.Notifications.Add(new Notification
                {
                    Id = IdGen.NewId(), BusinessId = businessId, Type = "SYNC_COMPLETE",
                    Title = $"Sync complete — {result.NewReviews} new review{(result.NewReviews > 1 ? "s" : "")}",
                    Message = $"Synced {result.TotalSynced} reviews via {(result.Source == "business_profile" ? "Google Business Profile" : "Google Places API")}.",
                });
                await _db.SaveChangesAsync();
            }
            else if (result.TotalSynced > 0)
            {
                _db.Notifications.Add(new Notification
                {
                    Id = IdGen.NewId(), BusinessId = businessId, Type = "SYNC_COMPLETE",
                    Title = "Sync complete — no new reviews",
                    Message = $"All {result.TotalSynced} reviews are already up to date.",
                });
                await _db.SaveChangesAsync();
            }

            return Ok(ApiResponse<object>.Ok(new
            {
                syncLog.Id, syncLog.BusinessId, syncLog.Status, syncLog.ReviewsSynced, syncLog.NewReviews,
                syncLog.UpdatedReviews, syncLog.StartedAt, syncLog.CompletedAt, syncLog.Duration,
            }, result.Error ?? $"Synced {result.TotalSynced} reviews ({result.NewReviews} new) via {(result.Source == "business_profile" ? "Google Business Profile" : "Google Places API")}."));
        }
        catch (Exception err)
        {
            syncLog.Status = "FAILED";
            syncLog.CompletedAt = DateTime.UtcNow;
            syncLog.Duration = (DateTime.UtcNow - start).TotalSeconds;
            syncLog.Errors = System.Text.Json.JsonSerializer.Serialize(new[] { err.Message });
            await _db.SaveChangesAsync();
            throw;
        }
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
            log.Id, log.BusinessId,
            status = log.Status == "SUCCESS" ? "success" : log.Status == "FAILED" ? "failed" : "running",
            log.ReviewsSynced, log.NewReviews, log.UpdatedReviews, log.StartedAt, log.CompletedAt, log.Duration, log.TriggeredBy,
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
