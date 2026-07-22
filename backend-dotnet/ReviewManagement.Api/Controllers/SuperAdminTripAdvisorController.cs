using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;
using ReviewManagement.Api.Services.TripAdvisor;
using PropertyModel = ReviewManagement.Api.Models.Property;

namespace ReviewManagement.Api.Controllers;

public class CreateTripAdvisorPropertyRequest
{
    public string TenantId { get; set; } = "";
    public string PropertyId { get; set; } = "";
    public string? PropertyName { get; set; }
    public string? ReviewUrl { get; set; }
    public bool AutoSync { get; set; } = true;
    public int SyncInterval { get; set; } = 1440;
    public bool Active { get; set; } = true;
}

public class UpdateTripAdvisorPropertyRequest
{
    public string? PropertyId { get; set; }
    public string? PropertyName { get; set; }
    public string? ReviewUrl { get; set; }
    public bool? AutoSync { get; set; }
    public int? SyncInterval { get; set; }
    public bool? Active { get; set; }
}

[ApiController]
[Route("api/superadmin/tripadvisor")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminTripAdvisorController : ControllerBase
{
    private static readonly int[] ValidSyncIntervals = { 15, 30, 60, 360, 720, 1440 };

    private readonly AppDbContext _db;
    private readonly TripAdvisorAuthService _auth;
    private readonly TripAdvisorApiClient _apiClient;
    private readonly TripAdvisorService _service;
    private readonly AuditService _audit;
    private readonly SettingsBlobService _blobs;

    public SuperAdminTripAdvisorController(
        AppDbContext db, TripAdvisorAuthService auth, TripAdvisorApiClient apiClient, TripAdvisorService service,
        AuditService audit, SettingsBlobService blobs)
    {
        _db = db;
        _auth = auth;
        _apiClient = apiClient;
        _service = service;
        _audit = audit;
        _blobs = blobs;
    }

    private string SuperAdminId => User.GetUserId()!;

    private Task LogAsync(string action, string? entityId, string description, object? newValues = null) =>
        _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = SuperAdminId, Action = action, EntityType = "TripAdvisorPropertyConfig",
            EntityId = entityId, Description = description, NewValues = newValues,
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString(),
        });

    [HttpGet("search")]
    public async Task<IActionResult> SearchLocations([FromQuery] string? query, [FromQuery] string? category)
    {
        if (string.IsNullOrEmpty(query)) return BadRequest(ApiResponse<object?>.Fail("query is required"));

        try
        {
            var auth = await _auth.ResolveGlobalAuthAsync();
            var results = await _apiClient.SearchLocationsAsync(auth, query, category);
            return Ok(ApiResponse<object>.Ok(results));
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    [HttpGet]
    public async Task<IActionResult> ListConnections()
    {
        var configs = await _db.TripAdvisorPropertyConfigs.Where(c => c.DeletedAt == null).ToListAsync();
        var businessIds = configs.Select(c => c.BusinessId).Distinct().ToList();
        var businesses = await _db.Businesses.Where(b => businessIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => new { b.Name, b.Slug });

        var data = new List<object>();
        foreach (var c in configs)
        {
            var reviewCount = await _db.TripAdvisorReviews.CountAsync(r => r.BusinessId == c.BusinessId && r.HotelId == c.HotelId);
            var failedSyncs = await _db.TripAdvisorSyncLogs.CountAsync(s => s.BusinessId == c.BusinessId && s.HotelId == c.HotelId && s.Status == "FAILED");
            var biz = businesses.GetValueOrDefault(c.BusinessId);

            data.Add(new
            {
                c.Id, c.BusinessId, businessName = biz?.Name, businessSlug = biz?.Slug, c.HotelId, c.PropertyId,
                c.PropertyName, c.ReviewUrl, c.Environment, c.ApiEnabled, c.AutoSyncEnabled, c.SyncIntervalMinutes,
                c.HealthStatus, c.LastSyncAt, c.LastSuccessfulSyncAt, c.LastError, reviewCount, failedSyncs,
            });
        }

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetConnection(string id)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        var logs = await _db.TripAdvisorSyncLogs.Where(s => s.BusinessId == config.BusinessId && s.HotelId == config.HotelId)
            .OrderByDescending(s => s.StartedAt).Take(100).ToListAsync();

        return Ok(ApiResponse<object>.Ok(new { config, logs }));
    }

    [HttpGet("{id}/logs")]
    public async Task<IActionResult> GetLogs(string id)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        var logs = await _db.TripAdvisorSyncLogs.Where(s => s.BusinessId == config.BusinessId && s.HotelId == config.HotelId)
            .OrderByDescending(s => s.StartedAt).Take(100).ToListAsync();

        return Ok(ApiResponse<object>.Ok(logs));
    }

    private async Task<IActionResult> SetEnabledAsync(string id, bool enabled)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        config.ApiEnabled = enabled;
        await _db.SaveChangesAsync();

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync(enabled ? "SUPERADMIN_ENABLE_TRIPADVISOR" : "SUPERADMIN_DISABLE_TRIPADVISOR", config.Id,
            $"{(enabled ? "Enabled" : "Disabled")} TripAdvisor integration for {business?.Name} / location {config.PropertyId}");

        return Ok(ApiResponse<object>.Ok(config));
    }

    [HttpPost("{id}/enable")]
    public Task<IActionResult> Enable(string id) => SetEnabledAsync(id, true);

    [HttpPost("{id}/disable")]
    public Task<IActionResult> Disable(string id) => SetEnabledAsync(id, false);

    [HttpPost("{id}/test-connection")]
    public async Task<IActionResult> TestConnection(string id)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        try
        {
            var auth = await _auth.ResolveAuthAsync(config.BusinessId, config.HotelId);
            var result = await _apiClient.TestConnectionAsync(auth);

            await LogAsync("SUPERADMIN_TEST_TRIPADVISOR_CONNECTION", config.Id, result.Message);

            return Ok(new { success = result.Ok, message = result.Message });
        }
        catch (Exception err)
        {
            return BadRequest(ApiResponse<object?>.Fail(err.Message));
        }
    }

    public record ForceSyncBody(bool? FullResync);

    [HttpPost("{id}/force-sync")]
    public async Task<IActionResult> ForceSync(string id, [FromBody] ForceSyncBody? body)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Connection not found"));

        var fullResync = body?.FullResync ?? false;

        // No queue infra in this deployment — run synchronously.
        var result = await _service.SyncPropertyAsync(config.BusinessId, config.HotelId, "manual", fullResync);

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_FORCE_SYNC_TRIPADVISOR", config.Id,
            $"Ran {(fullResync ? "full resync" : "sync")} for {business?.Name} / location {config.PropertyId}");

        return Ok(ApiResponse<object>.Ok(result));
    }

    [HttpGet("reviews")]
    public async Task<IActionResult> ListAllReviews(
        [FromQuery] string? businessId, [FromQuery] string? hotelId, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var query = _db.TripAdvisorReviews.AsQueryable();
        if (!string.IsNullOrEmpty(businessId)) query = query.Where(r => r.BusinessId == businessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(r => r.HotelId == hotelId);
        if (!string.IsNullOrEmpty(search))
            query = query.Where(r => r.GuestName.Contains(search) || (r.Title != null && r.Title.Contains(search)) || r.ReviewText.Contains(search));

        var total = await query.CountAsync();
        var reviews = await query.OrderByDescending(r => r.SubmittedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        var businessIds = reviews.Select(r => r.BusinessId).Distinct().ToList();
        var businesses = await _db.Businesses.Where(b => businessIds.Contains(b.Id)).ToDictionaryAsync(b => b.Id, b => new { b.Id, b.Name, b.Slug });

        var data = reviews.Select(r => new
        {
            r.Id, r.BusinessId, r.HotelId, r.PropertyId, r.ReviewId, r.GuestName, r.Title, r.ReviewText, r.Rating,
            r.SubmittedAt, r.IsReplied, r.ReplyText, business = businesses.GetValueOrDefault(r.BusinessId),
        });

        return Ok(ApiResponse<object>.Ok(new { reviews = data, total, page, limit, totalPages = (int)Math.Ceiling((double)total / limit) }));
    }

    [HttpPost("properties")]
    public async Task<IActionResult> CreateProperty([FromBody] CreateTripAdvisorPropertyRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.TenantId) || string.IsNullOrWhiteSpace(body.PropertyId))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));
        if (!ValidSyncIntervals.Contains(body.SyncInterval))
            return BadRequest(ApiResponse<object?>.Fail($"Sync interval must be one of: {string.Join(", ", ValidSyncIntervals)} minutes"));

        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == body.TenantId && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        if (await _db.TripAdvisorPropertyConfigs.AnyAsync(c => c.PropertyId == body.PropertyId && c.DeletedAt == null))
            return Conflict(ApiResponse<object?>.Fail("Property already exists", "A property with this Location ID is already connected."));

        var propertyName = !string.IsNullOrWhiteSpace(body.PropertyName) ? body.PropertyName!.Trim() : tenant.Name;

        var deleted = await _db.TripAdvisorPropertyConfigs.Where(c => c.PropertyId == body.PropertyId && c.DeletedAt != null)
            .OrderByDescending(c => c.DeletedAt).FirstOrDefaultAsync();

        TripAdvisorPropertyConfig config;
        if (deleted != null && deleted.BusinessId == tenant.Id)
        {
            deleted.DeletedAt = null;
            deleted.PropertyId = body.PropertyId;
            deleted.PropertyName = propertyName;
            deleted.ReviewUrl = string.IsNullOrEmpty(body.ReviewUrl) ? null : body.ReviewUrl;
            deleted.Environment = "production";
            deleted.ApiEnabled = body.Active;
            deleted.AutoSyncEnabled = body.AutoSync;
            deleted.SyncIntervalMinutes = body.SyncInterval;
            deleted.HealthStatus = "pending";
            deleted.LastError = null;
            config = deleted;
            await _db.SaveChangesAsync();
        }
        else
        {
            if (deleted != null)
            {
                // Cross-tenant reassignment: the old soft-deleted row belongs to a
                // different tenant. Its deletion is already permanently recorded in
                // the audit log; hard-delete here frees the propertyId slot so a
                // Super Admin can explicitly move a Location ID to a new tenant.
                var previousTenant = await _db.Businesses.Where(b => b.Id == deleted.BusinessId).Select(b => b.Name).FirstOrDefaultAsync();
                _db.TripAdvisorPropertyConfigs.Remove(deleted);
                await _db.SaveChangesAsync();
                await LogAsync("SUPERADMIN_REASSIGN_TRIPADVISOR_PROPERTY", deleted.Id,
                    $"Freed TripAdvisor location {body.PropertyId} from previously-deleted tenant \"{previousTenant ?? deleted.BusinessId}\" to reassign it to {tenant.Name}");
            }

            var properties = await _blobs.GetListAsync<PropertyModel>(tenant.Id, "properties");
            var property = new PropertyModel { Id = IdGen.NewId(), Name = propertyName, CreatedAt = DateTime.UtcNow.ToString("o") };
            properties.Add(property);
            await _blobs.SaveListAsync(tenant.Id, "properties", properties);

            config = new TripAdvisorPropertyConfig
            {
                Id = IdGen.NewId(), BusinessId = tenant.Id, HotelId = property.Id, PropertyId = body.PropertyId,
                PropertyName = propertyName, ReviewUrl = string.IsNullOrEmpty(body.ReviewUrl) ? null : body.ReviewUrl,
                Environment = "production", ApiEnabled = body.Active, AutoSyncEnabled = body.AutoSync,
                SyncIntervalMinutes = body.SyncInterval, HealthStatus = "pending",
            };
            _db.TripAdvisorPropertyConfigs.Add(config);
            await _db.SaveChangesAsync();
        }

        await LogAsync("SUPERADMIN_CREATE_TRIPADVISOR_PROPERTY", config.Id,
            $"Added TripAdvisor property \"{propertyName}\" (location {body.PropertyId}) for {tenant.Name}",
            new { propertyName, propertyId = body.PropertyId });

        // Connectivity check only — never touches LastSuccessfulSyncAt, so
        // the property's real first sync still gets the full backfill window.
        var message = "Property added successfully.";
        try
        {
            var auth = await _auth.ResolveAuthAsync(tenant.Id, config.HotelId);
            var result = await _apiClient.TestConnectionAsync(auth);
            config.LastError = result.Ok ? null : result.Message;
            config.HealthStatus = result.Ok ? "healthy" : "error";
            await _db.SaveChangesAsync();
            if (!result.Ok) message = "Unable to connect to TripAdvisor. Please verify the Location ID.";
        }
        catch (Exception err)
        {
            config.LastError = err.Message;
            config.HealthStatus = "error";
            await _db.SaveChangesAsync();
            message = "Unable to connect to TripAdvisor. Please verify the Location ID.";
        }

        return StatusCode(201, new { success = true, property = new
        {
            config.Id, config.BusinessId, config.HotelId, config.PropertyId, config.PropertyName, config.ReviewUrl,
            config.Environment, config.ApiEnabled, config.AutoSyncEnabled, config.SyncIntervalMinutes,
            config.HealthStatus, config.LastError, reviewCount = 0, failedSyncs = 0,
        }, message });
    }

    [HttpPut("properties/{id}")]
    public async Task<IActionResult> UpdateProperty(string id, [FromBody] UpdateTripAdvisorPropertyRequest body)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        if (body.SyncInterval.HasValue && !ValidSyncIntervals.Contains(body.SyncInterval.Value))
            return BadRequest(ApiResponse<object?>.Fail($"Sync interval must be one of: {string.Join(", ", ValidSyncIntervals)} minutes"));

        if (!string.IsNullOrEmpty(body.PropertyId) && body.PropertyId != config.PropertyId)
        {
            if (await _db.TripAdvisorPropertyConfigs.AnyAsync(c => c.PropertyId == body.PropertyId && c.DeletedAt == null && c.Id != config.Id))
                return Conflict(ApiResponse<object?>.Fail("Property already exists", "A property with this Location ID is already connected."));
        }

        if (!string.IsNullOrEmpty(body.PropertyName) && body.PropertyName != config.PropertyName)
        {
            var properties = await _blobs.GetListAsync<PropertyModel>(config.BusinessId, "properties");
            var prop = properties.FirstOrDefault(p => p.Id == config.HotelId);
            if (prop != null) { prop.Name = body.PropertyName; await _blobs.SaveListAsync(config.BusinessId, "properties", properties); }
        }

        config.PropertyId = body.PropertyId ?? config.PropertyId;
        config.PropertyName = body.PropertyName ?? config.PropertyName;
        if (body.ReviewUrl != null) config.ReviewUrl = body.ReviewUrl == "" ? null : body.ReviewUrl;
        config.ApiEnabled = body.Active ?? config.ApiEnabled;
        config.AutoSyncEnabled = body.AutoSync ?? config.AutoSyncEnabled;
        config.SyncIntervalMinutes = body.SyncInterval ?? config.SyncIntervalMinutes;
        await _db.SaveChangesAsync();

        var reviewCount = await _db.TripAdvisorReviews.CountAsync(r => r.BusinessId == config.BusinessId && r.HotelId == config.HotelId);
        var failedSyncs = await _db.TripAdvisorSyncLogs.CountAsync(s => s.BusinessId == config.BusinessId && s.HotelId == config.HotelId && s.Status == "FAILED");

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_UPDATE_TRIPADVISOR_PROPERTY", config.Id,
            $"Updated TripAdvisor property for {business?.Name} / location {config.PropertyId}");

        return Ok(new { success = true, property = new
        {
            config.Id, config.BusinessId, config.HotelId, config.PropertyId, config.PropertyName, config.ReviewUrl,
            config.Environment, config.ApiEnabled, config.AutoSyncEnabled, config.SyncIntervalMinutes,
            config.HealthStatus, config.LastError, reviewCount, failedSyncs,
        } });
    }

    [HttpDelete("properties/{id}")]
    public async Task<IActionResult> DeleteProperty(string id)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.Id == id && c.DeletedAt == null);
        if (config == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        config.DeletedAt = DateTime.UtcNow;
        config.ApiEnabled = false;
        config.AutoSyncEnabled = false;
        await _db.SaveChangesAsync();

        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == config.BusinessId);
        await LogAsync("SUPERADMIN_DELETE_TRIPADVISOR_PROPERTY", config.Id,
            $"Removed TripAdvisor property for {business?.Name} / location {config.PropertyId}");

        return Ok(ApiResponse.Ok("Property deleted"));
    }
}
