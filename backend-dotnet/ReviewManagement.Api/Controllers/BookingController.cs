using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;
using ReviewManagement.Api.Services.BookingCom;
using PropertyModel = ReviewManagement.Api.Models.Property;

namespace ReviewManagement.Api.Controllers;

public record HotelConfigRequest(
    string BookingHotelId, string? Username, string? Password, string? Environment,
    string? ApiBaseUrl, bool? ApiEnabled, bool? AutoSyncEnabled, bool? ReviewSyncEnabled, bool? ReplyEnabled);

public record BookingReplyRequest(string Text);
public record BookingSyncRequest(string? HotelId, bool? Full);
public record SetPropertyAccessRequest(List<string>? HotelIds);

[ApiController]
[Route("api/booking")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class BookingController : ControllerBase
{
    private static readonly string[] ViewRoles = { "OWNER", "MANAGER", "RECEPTION", "ADMIN" };
    private static readonly string[] ReplyRoles = { "OWNER", "MANAGER", "ADMIN" };
    private static readonly string[] WriteRoles = { "OWNER", "ADMIN" };

    private readonly AppDbContext _db;
    private readonly BookingAuthService _auth;
    private readonly BookingApiClient _apiClient;
    private readonly BookingAccessControlService _access;
    private readonly BookingComService _bookingService;
    private readonly BookingDashboardService _dashboard;
    private readonly AuditService _audit;
    private readonly SettingsBlobService _blobs;

    public BookingController(
        AppDbContext db, BookingAuthService auth, BookingApiClient apiClient, BookingAccessControlService access,
        BookingComService bookingService, BookingDashboardService dashboard, AuditService audit, SettingsBlobService blobs)
    {
        _db = db;
        _auth = auth;
        _apiClient = apiClient;
        _access = access;
        _bookingService = bookingService;
        _dashboard = dashboard;
        _audit = audit;
        _blobs = blobs;
    }

    private string BusinessId => User.GetBusinessId() ?? "";
    private string UserId => User.GetUserId() ?? "";
    private string? Role => User.GetRole();

    private IActionResult? RequireRole(string[] roles)
    {
        if (string.IsNullOrEmpty(BusinessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        if (Role == null || !roles.Contains(Role))
            return StatusCode(403, ApiResponse<object?>.Fail("Insufficient permissions"));
        return null;
    }

    // Mirrors bookingHotelGuard.ts: hotelId must be a real property of this
    // tenant (Settings "properties" blob), and non-OWNER users must have been
    // explicitly granted access to it.
    private async Task<IActionResult?> GuardHotelAsync(string hotelId)
    {
        var properties = await _blobs.GetListAsync<PropertyModel>(BusinessId, "properties");
        if (!properties.Any(p => p.Id == hotelId))
            return NotFound(ApiResponse<object?>.Fail("Hotel/property not found for this tenant"));

        var scope = await _access.ResolveHotelScopeAsync(UserId, BusinessId, Role);
        if (!scope.Unrestricted && !scope.HotelIds.Contains(hotelId))
            return StatusCode(403, ApiResponse<object?>.Fail("You do not have access to this property."));

        return null;
    }

    private static object ToConfigDto(BookingComHotelConfig c) => new
    {
        c.Id,
        c.HotelId,
        c.BookingHotelId,
        usernameMasked = EncryptionService.MaskUsername(c.Username),
        hasCredentials = !string.IsNullOrEmpty(c.CredentialsEncrypted),
        c.Environment,
        c.ApiBaseUrl,
        c.ApiEnabled,
        c.AutoSyncEnabled,
        c.ReviewSyncEnabled,
        c.ReplyEnabled,
        c.LastSyncAt,
        c.LastSuccessfulSyncAt,
        c.LastError,
        c.HealthStatus,
    };

    // ── Config ────────────────────────────────────────────────────────────

    [HttpGet("hotels/{hotelId}/config")]
    public async Task<IActionResult> GetConfig(string hotelId)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.BusinessId == BusinessId && c.HotelId == hotelId && c.DeletedAt == null);
        return Ok(ApiResponse<object?>.Ok(config != null ? ToConfigDto(config) : null));
    }

    [HttpPut("hotels/{hotelId}/config")]
    public async Task<IActionResult> SaveConfig(string hotelId, [FromBody] HotelConfigRequest body)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(WriteRoles); if (role != null) return role;

        if (string.IsNullOrWhiteSpace(body.BookingHotelId) || body.BookingHotelId.Length > 100)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var existing = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.BusinessId == BusinessId && c.HotelId == hotelId && c.DeletedAt == null);
        var isCreate = existing == null;

        string? credentialsEncrypted = null;
        if (!string.IsNullOrEmpty(body.Username) && !string.IsNullOrEmpty(body.Password))
        {
            var encryption = HttpContext.RequestServices.GetRequiredService<EncryptionService>();
            credentialsEncrypted = encryption.EncryptCredentials(body.Username, body.Password);
        }

        BookingComHotelConfig config;
        if (existing == null)
        {
            config = new BookingComHotelConfig
            {
                Id = IdGen.NewId(), BusinessId = BusinessId, HotelId = hotelId, BookingHotelId = body.BookingHotelId,
                Username = body.Username, CredentialsEncrypted = credentialsEncrypted,
                Environment = body.Environment ?? "production", ApiBaseUrl = string.IsNullOrEmpty(body.ApiBaseUrl) ? null : body.ApiBaseUrl,
                ApiEnabled = body.ApiEnabled ?? false, AutoSyncEnabled = body.AutoSyncEnabled ?? false,
                ReviewSyncEnabled = body.ReviewSyncEnabled ?? true, ReplyEnabled = body.ReplyEnabled ?? true,
            };
            _db.BookingComHotelConfigs.Add(config);
        }
        else
        {
            existing.BookingHotelId = body.BookingHotelId;
            existing.Username = body.Username ?? existing.Username;
            existing.CredentialsEncrypted = credentialsEncrypted ?? existing.CredentialsEncrypted;
            existing.Environment = body.Environment ?? existing.Environment;
            existing.ApiBaseUrl = !string.IsNullOrEmpty(body.ApiBaseUrl) ? body.ApiBaseUrl : existing.ApiBaseUrl;
            existing.ApiEnabled = body.ApiEnabled ?? existing.ApiEnabled;
            existing.AutoSyncEnabled = body.AutoSyncEnabled ?? existing.AutoSyncEnabled;
            existing.ReviewSyncEnabled = body.ReviewSyncEnabled ?? existing.ReviewSyncEnabled;
            existing.ReplyEnabled = body.ReplyEnabled ?? existing.ReplyEnabled;
            existing.UpdatedAt = DateTime.UtcNow;
            config = existing;
        }
        await _db.SaveChangesAsync();

        await _audit.LogAsync(new AuditLogOptions
        {
            UserId = UserId, BusinessId = BusinessId,
            Action = isCreate ? "ENABLE_BOOKING_INTEGRATION" : "UPDATE_BOOKING_CREDENTIALS",
            EntityType = "BookingComHotelConfig", EntityId = config.Id,
            NewValues = new { bookingHotelId = body.BookingHotelId, environment = config.Environment },
        });

        return StatusCode(isCreate ? 201 : 200, ApiResponse<object>.Ok(ToConfigDto(config), "Configuration saved"));
    }

    [HttpPost("hotels/{hotelId}/test-connection")]
    public async Task<IActionResult> TestConnection(string hotelId)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(WriteRoles); if (role != null) return role;

        try
        {
            var auth = await _auth.ResolveAuthAsync(BusinessId, hotelId);
            var result = await _apiClient.TestConnectionAsync(auth);

            await _audit.LogAsync(new AuditLogOptions
            {
                UserId = UserId, BusinessId = BusinessId, Action = "TEST_BOOKING_CONNECTION",
                EntityType = "BookingComHotelConfig", NewValues = new { ok = result.Ok, message = result.Message },
            });

            return Ok(new { success = result.Ok, message = result.Message });
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    private async Task<IActionResult> EnableDisableAsync(string hotelId, bool enabled)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.BusinessId == BusinessId && c.HotelId == hotelId && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Configuration not found"));

        config.ApiEnabled = enabled;
        await _db.SaveChangesAsync();

        await _audit.LogAsync(new AuditLogOptions
        {
            UserId = UserId, BusinessId = BusinessId,
            Action = enabled ? "ENABLE_BOOKING_INTEGRATION" : "DISABLE_BOOKING_INTEGRATION",
            EntityType = "BookingComHotelConfig", EntityId = config.Id,
        });

        return Ok(ApiResponse<object>.Ok(ToConfigDto(config)));
    }

    [HttpPost("hotels/{hotelId}/enable")]
    public async Task<IActionResult> Enable(string hotelId)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(WriteRoles); if (role != null) return role;
        return await EnableDisableAsync(hotelId, true);
    }

    [HttpPost("hotels/{hotelId}/disable")]
    public async Task<IActionResult> Disable(string hotelId)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(WriteRoles); if (role != null) return role;
        return await EnableDisableAsync(hotelId, false);
    }

    [HttpGet("hotels/{hotelId}/score")]
    public async Task<IActionResult> GetPropertyScore(string hotelId)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var score = await _db.BookingComPropertyScores.FirstOrDefaultAsync(s => s.BusinessId == BusinessId && s.HotelId == hotelId);
        return Ok(ApiResponse<object?>.Ok(score));
    }

    [HttpGet("hotels/{hotelId}/iframe")]
    public async Task<IActionResult> GetReviewIframe(string hotelId)
    {
        var guard = await GuardHotelAsync(hotelId); if (guard != null) return guard;
        var role = RequireRole(ViewRoles); if (role != null) return role;

        try
        {
            var iframeUrl = await _bookingService.FetchIframeUrlAsync(BusinessId, hotelId);
            return Ok(ApiResponse<object>.Ok(new { iframeUrl }));
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    // ── Property access ──────────────────────────────────────────────────

    [HttpGet("property-access")]
    public async Task<IActionResult> ListAccess()
    {
        var role = RequireRole(new[] { "OWNER" }); if (role != null) return role;

        var assignments = await _access.ListAssignmentsForBusinessAsync(BusinessId);
        var properties = await _blobs.GetListAsync<PropertyModel>(BusinessId, "properties");

        return Ok(ApiResponse<object>.Ok(new { users = assignments, properties = properties.Select(p => new { id = p.Id, name = p.Name }) }));
    }

    [HttpPut("property-access/{userId}")]
    public async Task<IActionResult> SetAccess(string userId, [FromBody] SetPropertyAccessRequest body)
    {
        var role = RequireRole(new[] { "OWNER" }); if (role != null) return role;

        var targetUser = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == BusinessId);
        if (targetUser == null) return NotFound(ApiResponse<object?>.Fail("User not found in this tenant"));
        if (targetUser.Role == "OWNER")
            return BadRequest(ApiResponse<object?>.Fail("OWNER users always have access to every property — nothing to assign."));

        var hotelIds = await _access.SetAssignedHotelsAsync(userId, BusinessId, body.HotelIds ?? new List<string>());

        await _audit.LogAsync(new AuditLogOptions
        {
            UserId = UserId, BusinessId = BusinessId, Action = "SET_BOOKING_PROPERTY_ACCESS",
            EntityType = "UserPropertyAccess", EntityId = userId, NewValues = new { hotelIds },
        });

        return Ok(ApiResponse<object>.Ok(new { userId, assignedHotelIds = hotelIds }));
    }

    // ── Dashboard / Reviews ───────────────────────────────────────────────

    [HttpGet("dashboard")]
    public async Task<IActionResult> GetDashboard([FromQuery] string? hotelId)
    {
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var scope = await _access.ResolveHotelScopeAsync(UserId, BusinessId, Role);
        if (!string.IsNullOrEmpty(hotelId) && !scope.Unrestricted && !scope.HotelIds.Contains(hotelId))
            return StatusCode(403, ApiResponse<object?>.Fail("You do not have access to this property."));

        var data = await _dashboard.GetDashboardAsync(BusinessId, hotelId, scope.Unrestricted ? null : scope.HotelIds);
        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("reviews")]
    public async Task<IActionResult> ListReviews(
        [FromQuery] string? hotelId, [FromQuery] string? score, [FromQuery] string? dateFrom, [FromQuery] string? dateTo,
        [FromQuery] string? country, [FromQuery] string? language, [FromQuery] string? replyStatus, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int limit = 20, [FromQuery] string sortBy = "reviewDate", [FromQuery] string sortOrder = "desc")
    {
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var scope = await _access.ResolveHotelScopeAsync(UserId, BusinessId, Role);
        if (!string.IsNullOrEmpty(hotelId) && !scope.Unrestricted && !scope.HotelIds.Contains(hotelId))
            return StatusCode(403, ApiResponse<object?>.Fail("You do not have access to this property."));
        var restrict = scope.Unrestricted ? null : scope.HotelIds;

        var query = BuildFilteredQuery(hotelId, score, dateFrom, dateTo, country, language, replyStatus, search, restrict);

        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        query = (sortBy, sortOrder) switch
        {
            ("score", "asc") => query.OrderBy(r => r.OverallScore),
            ("score", _) => query.OrderByDescending(r => r.OverallScore),
            ("createdAt", "asc") => query.OrderBy(r => r.CreatedAt),
            ("createdAt", _) => query.OrderByDescending(r => r.CreatedAt),
            (_, "asc") => query.OrderBy(r => r.CreatedTimestamp),
            _ => query.OrderByDescending(r => r.CreatedTimestamp),
        };

        var total = await query.CountAsync();
        var reviews = await query.Skip((page - 1) * limit).Take(limit).ToListAsync();

        var baseQuery = BuildFilteredQuery(hotelId, null, null, null, null, null, null, null, restrict);
        var countries = await baseQuery.Select(r => r.CountryCode).Distinct().Where(c => c != null).ToListAsync();
        var languages = await baseQuery.Select(r => r.LanguageCode).Distinct().Where(l => l != null).ToListAsync();

        return Ok(ApiResponse<object>.Ok(new
        {
            reviews, total, page, limit, totalPages = (int)Math.Ceiling((double)total / limit),
            filterValues = new { countries, languages },
        }));
    }

    private IQueryable<BookingComReview> BuildFilteredQuery(
        string? hotelId, string? score, string? dateFrom, string? dateTo, string? country, string? language,
        string? replyStatus, string? search, List<string>? restrictHotelIds)
    {
        var query = _db.BookingComReviews.Where(r => r.BusinessId == BusinessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(r => r.HotelId == hotelId);
        else if (restrictHotelIds != null) query = query.Where(r => restrictHotelIds.Contains(r.HotelId));

        if (!string.IsNullOrEmpty(score) && score != "all" && double.TryParse(score, out var scoreNum))
            query = query.Where(r => r.OverallScore >= scoreNum && r.OverallScore < scoreNum + 1);
        if (!string.IsNullOrEmpty(dateFrom) && DateTime.TryParse(dateFrom, out var from)) query = query.Where(r => r.CreatedTimestamp >= from);
        if (!string.IsNullOrEmpty(dateTo) && DateTime.TryParse(dateTo, out var to)) query = query.Where(r => r.CreatedTimestamp <= to);
        if (!string.IsNullOrEmpty(country) && country != "all") query = query.Where(r => r.CountryCode == country);
        if (!string.IsNullOrEmpty(language) && language != "all") query = query.Where(r => r.LanguageCode == language);
        if (replyStatus == "replied") query = query.Where(r => r.IsReplied);
        if (replyStatus == "unreplied") query = query.Where(r => !r.IsReplied);
        if (!string.IsNullOrEmpty(search))
            query = query.Where(r => r.GuestName.Contains(search) || (r.Headline != null && r.Headline.Contains(search)) ||
                (r.PositiveReview != null && r.PositiveReview.Contains(search)) || (r.NegativeReview != null && r.NegativeReview.Contains(search)));

        return query;
    }

    [HttpGet("reviews/export")]
    public async Task<IActionResult> ExportReviews(
        [FromQuery] string? hotelId, [FromQuery] string? score, [FromQuery] string? dateFrom, [FromQuery] string? dateTo,
        [FromQuery] string? country, [FromQuery] string? language, [FromQuery] string? replyStatus, [FromQuery] string? search,
        [FromQuery] string format = "csv")
    {
        var role = RequireRole(WriteRoles); if (role != null) return role;
        if (format != "csv") return BadRequest(ApiResponse<object?>.Fail("Unsupported format. Use csv."));

        var scope = await _access.ResolveHotelScopeAsync(UserId, BusinessId, Role);
        if (!string.IsNullOrEmpty(hotelId) && !scope.Unrestricted && !scope.HotelIds.Contains(hotelId))
            return StatusCode(403, ApiResponse<object?>.Fail("You do not have access to this property."));
        var restrict = scope.Unrestricted ? null : scope.HotelIds;

        var reviews = await BuildFilteredQuery(hotelId, score, dateFrom, dateTo, country, language, replyStatus, search, restrict)
            .OrderByDescending(r => r.CreatedTimestamp).ToListAsync();

        await _audit.LogAsync(new AuditLogOptions
        {
            UserId = UserId, BusinessId = BusinessId, Action = "EXPORT_BOOKING_REVIEWS",
            EntityType = "BookingComReview", NewValues = new { format, count = reviews.Count },
        });

        string Escape(string? s) => $"\"{(s ?? "").Replace("\"", "\"\"")}\"";
        var header = "Review Date,Guest Name,Reservation ID,Country,Language,Overall Score,Headline,Positive Review,Negative Review,Clean,Facilities,Location,Services,Staff,Value,Reply,Replied,Hotel";
        var rows = reviews.Select(r => string.Join(",", new[]
        {
            r.CreatedTimestamp.ToString("yyyy-MM-dd"), Escape(r.GuestName), Escape(r.ReservationId), Escape(r.CountryCode), Escape(r.LanguageCode),
            r.OverallScore.ToString(), Escape(r.Headline), Escape(r.PositiveReview), Escape(r.NegativeReview),
            r.CleanScore?.ToString() ?? "", r.FacilitiesScore?.ToString() ?? "", r.LocationScore?.ToString() ?? "",
            r.ServicesScore?.ToString() ?? "", r.StaffScore?.ToString() ?? "", r.ValueScore?.ToString() ?? "",
            Escape(r.ReplyText), r.IsReplied ? "Yes" : "No", Escape(r.HotelId),
        }));

        var csv = string.Join("\n", new[] { header }.Concat(rows));
        return File(System.Text.Encoding.UTF8.GetBytes(csv), "text/csv", $"booking-reviews-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}.csv");
    }

    [HttpGet("reviews/{id}")]
    public async Task<IActionResult> GetReview(string id)
    {
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var review = await _db.BookingComReviews.Include(r => r.Logs).FirstOrDefaultAsync(r => r.Id == id && r.BusinessId == BusinessId);
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));

        try { await _access.AssertHotelAccessibleAsync(UserId, BusinessId, Role, review.HotelId); }
        catch (HotelAccessException ex) { return StatusCode(403, ApiResponse<object?>.Fail(ex.Message)); }

        review.Logs = review.Logs.OrderByDescending(l => l.CreatedAt).Take(50).ToList();
        return Ok(ApiResponse<object>.Ok(review));
    }

    [HttpPost("reviews/{id}/reply")]
    public async Task<IActionResult> ReplyToReview(string id, [FromBody] BookingReplyRequest body)
    {
        var role = RequireRole(ReplyRoles); if (role != null) return role;

        if (string.IsNullOrWhiteSpace(body.Text) || body.Text.Trim().Length > 4000)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var review = await _db.BookingComReviews.FirstOrDefaultAsync(r => r.Id == id && r.BusinessId == BusinessId);
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));

        try { await _access.AssertHotelAccessibleAsync(UserId, BusinessId, Role, review.HotelId); }
        catch (HotelAccessException ex) { return StatusCode(403, ApiResponse<object?>.Fail(ex.Message)); }

        if (string.IsNullOrWhiteSpace(review.PositiveReview) && string.IsNullOrWhiteSpace(review.NegativeReview))
            return UnprocessableEntity(ApiResponse<object?>.Fail("This review has a score but no written comments — Booking.com does not allow replies to score-only reviews."));
        if (!string.IsNullOrEmpty(review.ReplyText) && review.ReplyText.Trim() == body.Text.Trim())
            return Conflict(ApiResponse<object?>.Fail("This reply has already been submitted for this review."));
        if (review.IsReplied)
            return Conflict(ApiResponse<object?>.Fail("A reply has already been posted to Booking.com for this review."));

        var result = await _bookingService.PostReplyAsync(BusinessId, id, body.Text, UserId);

        await _audit.LogAsync(new AuditLogOptions
        {
            UserId = UserId, BusinessId = BusinessId, Action = "POST_BOOKING_REPLY",
            EntityType = "BookingComReview", EntityId = id, NewValues = new { posted = result.Posted },
        });

        return StatusCode(result.Posted ? 201 : 502, new
        {
            success = result.Posted,
            message = result.Posted ? result.Message : $"Booking.com reply failed{(result.Message != null ? $": {result.Message}" : ".")}",
        });
    }

    [HttpPost("reviews/{id}/refresh")]
    public async Task<IActionResult> RefreshReview(string id)
    {
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var existing = await _db.BookingComReviews.FirstOrDefaultAsync(r => r.Id == id && r.BusinessId == BusinessId);
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));

        try { await _access.AssertHotelAccessibleAsync(UserId, BusinessId, Role, existing.HotelId); }
        catch (HotelAccessException ex) { return StatusCode(403, ApiResponse<object?>.Fail(ex.Message)); }

        try
        {
            var updated = await _bookingService.RefreshReviewFromBookingAsync(BusinessId, id, UserId);
            return Ok(ApiResponse<object>.Ok(updated, "Refreshed from Booking.com"));
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    [HttpPost("sync")]
    public async Task<IActionResult> TriggerSync([FromBody] BookingSyncRequest? body)
    {
        var role = RequireRole(ReplyRoles); if (role != null) return role;

        var scope = await _access.ResolveHotelScopeAsync(UserId, BusinessId, Role);
        if (!string.IsNullOrEmpty(body?.HotelId) && !scope.Unrestricted && !scope.HotelIds.Contains(body.HotelId))
            return StatusCode(403, ApiResponse<object?>.Fail("You do not have access to this property."));

        List<string> hotelIds;
        if (!string.IsNullOrEmpty(body?.HotelId)) hotelIds = new List<string> { body.HotelId };
        else hotelIds = await _db.BookingComHotelConfigs.Where(c => c.BusinessId == BusinessId && c.ApiEnabled).Select(c => c.HotelId).ToListAsync();

        if (!scope.Unrestricted)
        {
            var allowed = new HashSet<string>(scope.HotelIds);
            hotelIds = hotelIds.Where(allowed.Contains).ToList();
        }

        if (hotelIds.Count == 0)
            return BadRequest(ApiResponse<object?>.Fail("No Booking.com-configured hotels found for this tenant (or none assigned to you)."));

        // Node queues this on BullMQ/Redis for background processing; this
        // deployment has no queue infra, so it runs synchronously instead —
        // acceptable since the stub apiClient returns/fails immediately
        // rather than making a real (potentially slow) paginated API crawl.
        var results = new List<SyncResult>();
        foreach (var hotelId in hotelIds)
            results.Add(await _bookingService.SyncHotelAsync(BusinessId, hotelId, "manual", body?.Full ?? false));

        await _audit.LogAsync(new AuditLogOptions
        {
            UserId = UserId, BusinessId = BusinessId, Action = "SYNC_BOOKING_REVIEWS",
            EntityType = "BookingComReview", NewValues = new { hotelIds, full = body?.Full ?? false },
        });

        return Ok(ApiResponse<object>.Ok(new { hotelIds, full = body?.Full ?? false, results }));
    }

    [HttpGet("sync-logs")]
    public async Task<IActionResult> GetSyncLogs([FromQuery] string? hotelId)
    {
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var scope = await _access.ResolveHotelScopeAsync(UserId, BusinessId, Role);
        if (!string.IsNullOrEmpty(hotelId) && !scope.Unrestricted && !scope.HotelIds.Contains(hotelId))
            return StatusCode(403, ApiResponse<object?>.Fail("You do not have access to this property."));

        var query = _db.BookingComSyncLogs.Where(s => s.BusinessId == BusinessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(s => s.HotelId == hotelId);
        var logs = await query.OrderByDescending(s => s.StartedAt).Take(100).ToListAsync();

        var visible = scope.Unrestricted ? logs : logs.Where(l => scope.HotelIds.Contains(l.HotelId)).ToList();
        return Ok(ApiResponse<object>.Ok(visible));
    }
}
