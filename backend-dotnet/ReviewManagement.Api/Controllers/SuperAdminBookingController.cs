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

public class CreateBookingPropertyRequest
{
    public string TenantId { get; set; } = "";
    public string HotelId { get; set; } = "";
    public string? PropertyName { get; set; }
    public string Environment { get; set; } = "production";
    public string? Username { get; set; }
    public string? Password { get; set; }
    public bool AutoSync { get; set; } = true;
    public int SyncInterval { get; set; } = 30;
    public bool Active { get; set; } = true;
}

public class UpdateBookingPropertyRequest
{
    public string? PropertyName { get; set; }
    public string? HotelId { get; set; }
    public string? Environment { get; set; }
    public string? Username { get; set; }
    public string? Password { get; set; }
    public bool? AutoSync { get; set; }
    public int? SyncInterval { get; set; }
    public bool? Active { get; set; }
}

[ApiController]
[Route("api/superadmin/bookingcom")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminBookingController : ControllerBase
{
    private static readonly int[] ValidSyncIntervals = { 15, 30, 60, 360, 720, 1440 };

    private readonly AppDbContext _db;
    private readonly BookingAuthService _auth;
    private readonly BookingApiClient _apiClient;
    private readonly BookingComService _bookingService;
    private readonly AuditService _audit;
    private readonly SettingsBlobService _blobs;
    private readonly EncryptionService _encryption;

    public SuperAdminBookingController(
        AppDbContext db, BookingAuthService auth, BookingApiClient apiClient, BookingComService bookingService,
        AuditService audit, SettingsBlobService blobs, EncryptionService encryption)
    {
        _db = db;
        _auth = auth;
        _apiClient = apiClient;
        _bookingService = bookingService;
        _audit = audit;
        _blobs = blobs;
        _encryption = encryption;
    }

    private string SuperAdminId => User.GetUserId()!;

    private Task LogAsync(string action, string? entityId, string description, object? newValues = null) =>
        _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = SuperAdminId, Action = action, EntityType = "BookingComHotelConfig",
            EntityId = entityId, Description = description, NewValues = newValues,
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString(),
        });

    private static object OmitCredentials(BookingComHotelConfig c) => new
    {
        c.Id, c.BusinessId, c.HotelId, c.BookingHotelId, c.PropertyName, c.Username, c.Environment, c.ApiBaseUrl,
        c.ApiEnabled, c.AutoSyncEnabled, c.ReviewSyncEnabled, c.ReplyEnabled, c.SyncIntervalMinutes,
        c.LastSyncAt, c.LastSuccessfulSyncAt, c.LastError, c.HealthStatus, c.CreatedAt, c.UpdatedAt,
    };

    // ── Connections ───────────────────────────────────────────────────────

    [HttpGet]
    public async Task<IActionResult> ListConnections()
    {
        var configs = await _db.BookingComHotelConfigs.Where(c => c.DeletedAt == null).ToListAsync();
        var businessIds = configs.Select(c => c.BusinessId).Distinct().ToList();
        var businesses = await _db.Businesses.Where(b => businessIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => new { b.Name, b.Slug });

        var data = new List<object>();
        foreach (var c in configs)
        {
            var reviewCount = await _db.BookingComReviews.CountAsync(r => r.BusinessId == c.BusinessId && r.HotelId == c.HotelId);
            var failedSyncs = await _db.BookingComSyncLogs.CountAsync(s => s.BusinessId == c.BusinessId && s.HotelId == c.HotelId && s.Status == "FAILED");
            var biz = businesses.GetValueOrDefault(c.BusinessId);

            data.Add(new
            {
                c.Id, c.BusinessId, businessName = biz?.Name, businessSlug = biz?.Slug, c.HotelId, c.BookingHotelId,
                c.PropertyName, usernameMasked = EncryptionService.MaskUsername(c.Username), c.Environment,
                c.ApiEnabled, c.AutoSyncEnabled, c.SyncIntervalMinutes, c.HealthStatus, c.LastSyncAt,
                c.LastSuccessfulSyncAt, c.LastError, reviewCount, failedSyncs,
            });
        }

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetConnection(string id)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        var logs = await _db.BookingComSyncLogs.Where(s => s.BusinessId == config.BusinessId && s.HotelId == config.HotelId)
            .OrderByDescending(s => s.StartedAt).Take(100).ToListAsync();

        return Ok(ApiResponse<object>.Ok(new { config = OmitCredentials(config), logs }));
    }

    [HttpGet("{id}/logs")]
    public async Task<IActionResult> GetLogs(string id)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        var logs = await _db.BookingComSyncLogs.Where(s => s.BusinessId == config.BusinessId && s.HotelId == config.HotelId)
            .OrderByDescending(s => s.StartedAt).Take(100).ToListAsync();

        return Ok(ApiResponse<object>.Ok(logs));
    }

    private async Task<IActionResult> SetEnabledAsync(string id, bool enabled)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        config.ApiEnabled = enabled;
        await _db.SaveChangesAsync();

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync(enabled ? "SUPERADMIN_ENABLE_BOOKING" : "SUPERADMIN_DISABLE_BOOKING", config.Id,
            $"{(enabled ? "Enabled" : "Disabled")} Booking.com integration for {business?.Name} / hotel {config.HotelId}");

        return Ok(ApiResponse<object>.Ok(config));
    }

    [HttpPost("{id}/enable")]
    public Task<IActionResult> Enable(string id) => SetEnabledAsync(id, true);

    [HttpPost("{id}/disable")]
    public Task<IActionResult> Disable(string id) => SetEnabledAsync(id, false);

    [HttpPost("{id}/test-connection")]
    public async Task<IActionResult> TestConnection(string id)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        try
        {
            var auth = await _auth.ResolveAuthAsync(config.BusinessId, config.HotelId);
            var result = await _apiClient.TestConnectionAsync(auth);

            await LogAsync("SUPERADMIN_TEST_BOOKING_CONNECTION", config.Id, result.Message);

            return Ok(new { success = result.Ok, message = result.Message });
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    [HttpPost("{id}/force-sync")]
    public async Task<IActionResult> ForceSync(string id, [FromBody] JsonBody? body)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        var full = body?.Full ?? false;

        // No queue infra in this deployment — run synchronously (stub apiClient
        // returns/fails immediately, unlike a real paginated Booking.com crawl).
        var result = await _bookingService.SyncHotelAsync(config.BusinessId, config.HotelId, "manual", full);

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_FORCE_SYNC_BOOKING", config.Id,
            $"Ran {(full ? "full" : "incremental")} sync for {business?.Name} / hotel {config.HotelId}");

        return Ok(ApiResponse<object>.Ok(result));
    }

    public record JsonBody(bool? Full);

    [HttpPost("{id}/reset-credentials")]
    public async Task<IActionResult> ResetCredentials(string id)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        config.Username = null;
        config.CredentialsEncrypted = null;
        config.ApiEnabled = false;
        config.HealthStatus = null;
        config.LastError = null;
        await _db.SaveChangesAsync();

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_RESET_BOOKING_CREDENTIALS", config.Id,
            $"Reset Booking.com credentials for {business?.Name} / hotel {config.HotelId}");

        return Ok(ApiResponse<object>.Ok(config, "Credentials reset. The tenant must reconnect."));
    }

    // ── Cross-tenant reviews ──────────────────────────────────────────────

    [HttpGet("reviews")]
    public async Task<IActionResult> ListAllReviews(
        [FromQuery] string? businessId, [FromQuery] string? hotelId, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var query = _db.BookingComReviews.AsQueryable();
        if (!string.IsNullOrEmpty(businessId)) query = query.Where(r => r.BusinessId == businessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(r => r.HotelId == hotelId);
        if (!string.IsNullOrEmpty(search))
            query = query.Where(r => r.GuestName.Contains(search) || (r.Headline != null && r.Headline.Contains(search)) ||
                (r.PositiveReview != null && r.PositiveReview.Contains(search)) || (r.NegativeReview != null && r.NegativeReview.Contains(search)));

        var total = await query.CountAsync();
        var reviews = await query.OrderByDescending(r => r.CreatedTimestamp).Skip((page - 1) * limit).Take(limit).ToListAsync();

        var businessIds = reviews.Select(r => r.BusinessId).Distinct().ToList();
        var businesses = await _db.Businesses.Where(b => businessIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => new { b.Id, b.Name, b.Slug });

        var data = reviews.Select(r => new
        {
            r.Id, r.BusinessId, r.HotelId, r.BookingHotelId, r.ReviewId, r.GuestName, r.CountryCode, r.LanguageCode,
            r.Headline, r.PositiveReview, r.NegativeReview, r.OverallScore, r.CreatedTimestamp, r.IsReplied, r.ReplyText,
            business = businesses.GetValueOrDefault(r.BusinessId),
        });

        return Ok(ApiResponse<object>.Ok(new { reviews = data, total, page, limit, totalPages = (int)Math.Ceiling((double)total / limit) }));
    }

    [HttpGet("reviews/{id}")]
    public async Task<IActionResult> GetAnyReview(string id)
    {
        var review = await _db.BookingComReviews.Include(r => r.Logs).FirstOrDefaultAsync(r => r.Id == id);
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));

        var business = await _db.Businesses.Where(b => b.Id == review.BusinessId).Select(b => new { b.Id, b.Name, b.Slug }).FirstOrDefaultAsync();
        review.Logs = review.Logs.OrderByDescending(l => l.CreatedAt).Take(50).ToList();

        return Ok(ApiResponse<object>.Ok(new { review, business }));
    }

    // ── Cross-tenant properties ───────────────────────────────────────────

    [HttpGet("properties")]
    public async Task<IActionResult> ListAllProperties()
    {
        var businesses = await _db.Businesses.Where(b => b.DeletedAt == null).Select(b => new { b.Id, b.Name, b.Slug }).ToListAsync();
        if (businesses.Count == 0) return Ok(ApiResponse<object>.Ok(Array.Empty<object>()));

        var businessIds = businesses.Select(b => b.Id).ToList();
        var settingsRows = await _db.Settings.Where(s => s.Section == "properties" && s.BusinessId != null && businessIds.Contains(s.BusinessId!)).ToListAsync();
        var configs = await _db.BookingComHotelConfigs.Where(c => businessIds.Contains(c.BusinessId) && c.DeletedAt == null).ToListAsync();
        var reviewCounts = await _db.BookingComReviews.Where(r => businessIds.Contains(r.BusinessId))
            .GroupBy(r => new { r.BusinessId, r.HotelId }).Select(g => new { g.Key.BusinessId, g.Key.HotelId, Count = g.Count() }).ToListAsync();

        var configByKey = configs.ToDictionary(c => $"{c.BusinessId}:{c.HotelId}");
        var countByKey = reviewCounts.ToDictionary(r => $"{r.BusinessId}:{r.HotelId}", r => r.Count);
        var businessById = businesses.ToDictionary(b => b.Id);

        var result = new List<object>();
        foreach (var row in settingsRows)
        {
            if (row.BusinessId == null || !businessById.TryGetValue(row.BusinessId, out var business)) continue;

            List<PropertyModel> properties;
            try { properties = System.Text.Json.JsonSerializer.Deserialize<List<PropertyModel>>(row.Data) ?? new(); }
            catch { properties = new(); }

            foreach (var p in properties)
            {
                var key = $"{business.Id}:{p.Id}";
                var config = configByKey.GetValueOrDefault(key);
                result.Add(new
                {
                    hotelId = p.Id, name = p.Name, propertyType = p.PropertyType, city = p.City, country = p.Country,
                    businessId = business.Id, businessName = business.Name, businessSlug = business.Slug,
                    bookingConfigured = config != null, bookingHotelId = config?.BookingHotelId,
                    apiEnabled = config?.ApiEnabled ?? false, healthStatus = config?.HealthStatus,
                    reviewCount = countByKey.GetValueOrDefault(key, 0),
                });
            }
        }

        return Ok(ApiResponse<object>.Ok(result));
    }

    [HttpPost("properties")]
    public async Task<IActionResult> CreateProperty([FromBody] CreateBookingPropertyRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.TenantId) || string.IsNullOrWhiteSpace(body.HotelId) || !long.TryParse(body.HotelId, out var numericHotelId) || numericHotelId <= 0)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));
        if (!ValidSyncIntervals.Contains(body.SyncInterval))
            return BadRequest(ApiResponse<object?>.Fail($"Sync interval must be one of: {string.Join(", ", ValidSyncIntervals)} minutes"));

        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == body.TenantId && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        if (await _db.BookingComHotelConfigs.AnyAsync(c => c.BookingHotelId == body.HotelId && c.DeletedAt == null))
            return Conflict(ApiResponse<object?>.Fail("Hotel already exists", "A property with this Hotel ID is already connected."));

        var propertyName = !string.IsNullOrWhiteSpace(body.PropertyName) ? body.PropertyName!.Trim() : tenant.Name;

        var deleted = await _db.BookingComHotelConfigs.Where(c => c.BookingHotelId == body.HotelId && c.DeletedAt != null)
            .OrderByDescending(c => c.DeletedAt).FirstOrDefaultAsync();

        BookingComHotelConfig config;
        string? credentialsEncrypted = !string.IsNullOrEmpty(body.Username) && !string.IsNullOrEmpty(body.Password)
            ? _encryption.EncryptCredentials(body.Username, body.Password) : null;

        if (deleted != null && deleted.BusinessId == tenant.Id)
        {
            deleted.DeletedAt = null;
            deleted.BookingHotelId = body.HotelId;
            deleted.PropertyName = propertyName;
            deleted.Username = body.Username ?? deleted.Username;
            deleted.CredentialsEncrypted = credentialsEncrypted ?? deleted.CredentialsEncrypted;
            deleted.Environment = body.Environment;
            deleted.ApiBaseUrl = "https://supply-xml.booking.com";
            deleted.ApiEnabled = body.Active;
            deleted.AutoSyncEnabled = body.AutoSync;
            deleted.SyncIntervalMinutes = body.SyncInterval;
            deleted.HealthStatus = "pending";
            deleted.LastError = null;
            config = deleted;
            await _db.SaveChangesAsync();
        }
        else if (deleted != null)
        {
            return Conflict(ApiResponse<object?>.Fail("Hotel already exists",
                "This Hotel ID was previously connected to a different tenant and deleted. Contact support to free it up."));
        }
        else
        {
            var properties = await _blobs.GetListAsync<PropertyModel>(tenant.Id, "properties");
            var property = new PropertyModel { Id = IdGen.NewId(), Name = propertyName, CreatedAt = DateTime.UtcNow.ToString("o") };
            properties.Add(property);
            await _blobs.SaveListAsync(tenant.Id, "properties", properties);

            config = new BookingComHotelConfig
            {
                Id = IdGen.NewId(), BusinessId = tenant.Id, HotelId = property.Id, BookingHotelId = body.HotelId,
                PropertyName = propertyName, Username = body.Username, CredentialsEncrypted = credentialsEncrypted,
                Environment = body.Environment, ApiBaseUrl = "https://supply-xml.booking.com",
                ApiEnabled = body.Active, AutoSyncEnabled = body.AutoSync, SyncIntervalMinutes = body.SyncInterval,
                HealthStatus = "pending",
            };
            _db.BookingComHotelConfigs.Add(config);
            await _db.SaveChangesAsync();
        }

        await LogAsync("SUPERADMIN_CREATE_BOOKING_PROPERTY", config.Id,
            $"Added Booking.com property \"{propertyName}\" (hotel {body.HotelId}) for {tenant.Name}",
            new { propertyName, hotelId = body.HotelId, environment = body.Environment });

        var message = "Property added successfully.";
        try
        {
            var auth = await _auth.ResolveAuthAsync(tenant.Id, config.HotelId);
            var result = await _apiClient.TestConnectionAsync(auth);
            config.LastSyncAt = DateTime.UtcNow;
            config.HealthStatus = result.Ok ? "healthy" : "error";
            config.LastError = result.Ok ? null : result.Message;
            await _db.SaveChangesAsync();
            if (!result.Ok) message = "Unable to connect to Booking.com. Please verify credentials.";
        }
        catch (Exception err)
        {
            config.LastSyncAt = DateTime.UtcNow;
            config.HealthStatus = "error";
            config.LastError = err.Message;
            await _db.SaveChangesAsync();
            message = "Unable to connect to Booking.com. Please verify credentials.";
        }

        return StatusCode(201, new { success = true, property = new
        {
            id = config.Id, businessId = config.BusinessId, hotelId = config.HotelId, bookingHotelId = config.BookingHotelId,
            propertyName = config.PropertyName, environment = config.Environment, apiEnabled = config.ApiEnabled,
            autoSyncEnabled = config.AutoSyncEnabled, syncIntervalMinutes = config.SyncIntervalMinutes,
            healthStatus = config.HealthStatus, lastError = config.LastError, reviewCount = 0, failedSyncs = 0,
        }, message });
    }

    [HttpPut("properties/{id}")]
    public async Task<IActionResult> UpdateProperty(string id, [FromBody] UpdateBookingPropertyRequest body)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        if (body.SyncInterval.HasValue && !ValidSyncIntervals.Contains(body.SyncInterval.Value))
            return BadRequest(ApiResponse<object?>.Fail($"Sync interval must be one of: {string.Join(", ", ValidSyncIntervals)} minutes"));

        if (!string.IsNullOrEmpty(body.HotelId) && body.HotelId != config.BookingHotelId)
        {
            if (await _db.BookingComHotelConfigs.AnyAsync(c => c.BookingHotelId == body.HotelId && c.DeletedAt == null && c.Id != config.Id))
                return Conflict(ApiResponse<object?>.Fail("Hotel already exists", "A property with this Hotel ID is already connected."));
        }

        if (!string.IsNullOrEmpty(body.PropertyName) && body.PropertyName != config.PropertyName)
        {
            var properties = await _blobs.GetListAsync<PropertyModel>(config.BusinessId, "properties");
            var prop = properties.FirstOrDefault(p => p.Id == config.HotelId);
            if (prop != null) { prop.Name = body.PropertyName; await _blobs.SaveListAsync(config.BusinessId, "properties", properties); }
        }

        var credentialsEncrypted = !string.IsNullOrEmpty(body.Username) && !string.IsNullOrEmpty(body.Password)
            ? _encryption.EncryptCredentials(body.Username, body.Password)
            : !string.IsNullOrEmpty(body.Password) ? _encryption.EncryptCredentials(config.Username ?? "", body.Password) : null;

        config.BookingHotelId = body.HotelId ?? config.BookingHotelId;
        config.PropertyName = body.PropertyName ?? config.PropertyName;
        config.Username = body.Username ?? config.Username;
        config.CredentialsEncrypted = credentialsEncrypted ?? config.CredentialsEncrypted;
        config.Environment = body.Environment ?? config.Environment;
        config.ApiEnabled = body.Active ?? config.ApiEnabled;
        config.AutoSyncEnabled = body.AutoSync ?? config.AutoSyncEnabled;
        config.SyncIntervalMinutes = body.SyncInterval ?? config.SyncIntervalMinutes;
        await _db.SaveChangesAsync();

        var reviewCount = await _db.BookingComReviews.CountAsync(r => r.BusinessId == config.BusinessId && r.HotelId == config.HotelId);
        var failedSyncs = await _db.BookingComSyncLogs.CountAsync(s => s.BusinessId == config.BusinessId && s.HotelId == config.HotelId && s.Status == "FAILED");

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_UPDATE_BOOKING_PROPERTY", config.Id,
            $"Updated Booking.com property for {business?.Name} / hotel {config.BookingHotelId}");

        return Ok(new { success = true, property = new
        {
            config.Id, config.BusinessId, config.HotelId, config.BookingHotelId, config.PropertyName, config.Username,
            config.Environment, config.ApiBaseUrl, config.ApiEnabled, config.AutoSyncEnabled, config.ReviewSyncEnabled,
            config.ReplyEnabled, config.SyncIntervalMinutes, config.LastSyncAt, config.LastSuccessfulSyncAt,
            config.LastError, config.HealthStatus, config.CreatedAt, config.UpdatedAt,
            reviewCount, failedSyncs,
        } });
    }

    [HttpDelete("properties/{id}")]
    public async Task<IActionResult> DeleteProperty(string id)
    {
        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        config.DeletedAt = DateTime.UtcNow;
        config.ApiEnabled = false;
        config.AutoSyncEnabled = false;
        await _db.SaveChangesAsync();

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_DELETE_BOOKING_PROPERTY", config.Id,
            $"Removed Booking.com property for {business?.Name} / hotel {config.BookingHotelId}");

        return Ok(ApiResponse.Ok("Property deleted"));
    }
}
