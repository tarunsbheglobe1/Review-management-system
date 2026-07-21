using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;
using PropertyModel = ReviewManagement.Api.Models.Property;

namespace ReviewManagement.Api.Controllers;

public class CreateTenantRequest
{
    public string CompanyName { get; set; } = "";
    public string OwnerName { get; set; } = "";
    public string Email { get; set; } = "";
    public string? Password { get; set; }
    public string? Phone { get; set; }
    public string? GstNumber { get; set; }
    public string? PlaceId { get; set; }
    public string? BookingHotelId { get; set; }
    public string? Country { get; set; }
    public string? State { get; set; }
    public string? City { get; set; }
    public string? Address { get; set; }
    public string? Website { get; set; }
    public string? LogoUrl { get; set; }
    public string? Timezone { get; set; }
    public string? Currency { get; set; }
    public string? Language { get; set; }
    public string? Plan { get; set; }
    public int? TrialDays { get; set; }
    public List<string>? Modules { get; set; }
    public int? MaxHotels { get; set; }
    public int? MaxUsers { get; set; }
    public int? MaxRooms { get; set; }
    public int? MaxBookings { get; set; }
    public int? StorageLimit { get; set; }
    public int? ApiCallsLimit { get; set; }
    public int? SmsCredits { get; set; }
    public int? EmailLimit { get; set; }
    public int? WhatsappCredits { get; set; }
    public int? MaxAiTokens { get; set; }
}

public class UpdateTenantRequest
{
    public string? Name { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? Website { get; set; }
    public string? Address { get; set; }
    public string? Country { get; set; }
    public string? State { get; set; }
    public string? City { get; set; }
    public string? GstNumber { get; set; }
    public string? PlaceId { get; set; }
    public string? LogoUrl { get; set; }
    public string? Timezone { get; set; }
    public string? Currency { get; set; }
    public string? Language { get; set; }
    public string? BrandColor { get; set; }
    public string? Theme { get; set; }
    public string? Plan { get; set; }
    public string? Status { get; set; }
    public DateTime? TrialEndsAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

public record SuspendTenantRequest(string? Reason);
public record ModuleUpdate(string Module, bool IsEnabled);
public record UpdateModulesRequest(List<ModuleUpdate> Modules);

public record UpdateLimitsRequest(
    int? MaxHotels, int? MaxUsers, int? MaxRooms, int? MaxBookings, int? StorageLimit,
    int? ApiCallsLimit, int? SmsCredits, int? EmailLimit, int? WhatsappCredits, int? MaxAiTokens);

public record CreateTenantUserRequest(string Name, string Email, string? Password, string? Role);
public record UpdateTenantUserRequest(string? Name, string? Email, string? Role, bool? IsActive);

public class TenantPropertyRequest
{
    public string? Name { get; set; }
    public string? PropertyType { get; set; }
    public string? StarRating { get; set; }
    public string? Address { get; set; }
    public string? City { get; set; }
    public string? State { get; set; }
    public string? Country { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Website { get; set; }
    public string? Description { get; set; }
    public string? ManagerName { get; set; }
    public string? ManagerTitle { get; set; }
    public string? AiInstructions { get; set; }
}

[ApiController]
[Route("api/superadmin/tenants")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminTenantsController : ControllerBase
{
    private static readonly string[] ValidRoles = { "OWNER", "MANAGER", "STAFF", "VIEWER" };

    private readonly AppDbContext _db;
    private readonly TenantService _tenants;
    private readonly AuditService _audit;
    private readonly SettingsBlobService _blobs;

    public SuperAdminTenantsController(AppDbContext db, TenantService tenants, AuditService audit, SettingsBlobService blobs)
    {
        _db = db;
        _tenants = tenants;
        _audit = audit;
        _blobs = blobs;
    }

    private string SuperAdminId => User.GetUserId()!;

    private Task LogAsync(string action, string entityType, string? entityId, string description, object? oldValues = null, object? newValues = null) =>
        _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = SuperAdminId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Description = description,
            OldValues = oldValues,
            NewValues = newValues,
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString(),
        });

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int page = 1, [FromQuery] int limit = 20, [FromQuery] string? search = null, [FromQuery] string? status = null)
    {
        page = Math.Max(1, page);
        limit = Math.Max(1, limit);

        var query = _db.Businesses.Where(b => b.DeletedAt == null);
        if (!string.IsNullOrEmpty(search))
            query = query.Where(b => b.Name.Contains(search) || (b.Email != null && b.Email.Contains(search)) || b.Slug.Contains(search));
        if (!string.IsNullOrEmpty(status))
            query = query.Where(b => b.Status == status);

        var total = await query.CountAsync();
        var tenants = await query.OrderByDescending(b => b.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        var ids = tenants.Select(t => t.Id).ToList();
        var ownerIds = tenants.Select(t => t.OwnerId).ToList();
        var owners = await _db.Users.Where(u => ownerIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => new { u.Id, u.Name, u.Email, u.LastLogin });
        var subs = await _db.Subscriptions.Where(s => ids.Contains(s.BusinessId)).Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt).ToListAsync();
        var modules = await _db.TenantModules.Where(m => ids.Contains(m.BusinessId) && m.IsEnabled).ToListAsync();
        var userCounts = await _db.Users.Where(u => u.BusinessId != null && ids.Contains(u.BusinessId)).GroupBy(u => u.BusinessId)
            .Select(g => new { BusinessId = g.Key!, Count = g.Count() }).ToDictionaryAsync(x => x.BusinessId, x => x.Count);
        var reviewCounts = await _db.Reviews.Where(r => r.BusinessId != null && ids.Contains(r.BusinessId)).GroupBy(r => r.BusinessId)
            .Select(g => new { BusinessId = g.Key!, Count = g.Count() }).ToDictionaryAsync(x => x.BusinessId, x => x.Count);

        var data = tenants.Select(t => new
        {
            t.Id, t.Name, t.Slug, t.Industry, t.OwnerId, t.LogoUrl, t.IsActive, t.Plan, t.Status,
            t.Phone, t.Email, t.Website, t.Address, t.Country, t.State, t.City, t.PlaceId,
            t.Timezone, t.Currency, t.Language, t.TrialEndsAt, t.ExpiresAt, t.CreatedAt, t.UpdatedAt,
            owner = owners.TryGetValue(t.OwnerId, out var o) ? o : null,
            subscriptions = subs.Where(s => s.BusinessId == t.Id).Take(1),
            modules = modules.Where(m => m.BusinessId == t.Id).Select(m => new { m.Module }),
            _count = new { tenantUsers = userCounts.TryGetValue(t.Id, out var uc) ? uc : 0, reviews = reviewCounts.TryGetValue(t.Id, out var rc) ? rc : 0 },
        });

        return Ok(ApiResponse<object>.Ok(new { tenants = data, total, page, limit, pages = (int)Math.Ceiling((double)total / limit) }));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateTenantRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.CompanyName) || body.CompanyName.Length < 2 ||
            string.IsNullOrWhiteSpace(body.OwnerName) || body.OwnerName.Length < 2 ||
            string.IsNullOrWhiteSpace(body.Email))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        if (await _db.Users.AnyAsync(u => u.Email == body.Email))
            return Conflict(ApiResponse<object?>.Fail("Email already registered"));

        var (business, owner, password) = await _tenants.CreateTenantAsync(new CreateTenantInput
        {
            CompanyName = body.CompanyName, OwnerName = body.OwnerName, Email = body.Email, Password = body.Password,
            Phone = body.Phone, GstNumber = body.GstNumber, PlaceId = body.PlaceId, BookingHotelId = body.BookingHotelId,
            Country = body.Country, State = body.State, City = body.City, Address = body.Address, Website = body.Website,
            LogoUrl = body.LogoUrl, Timezone = body.Timezone, Currency = body.Currency, Language = body.Language,
            Plan = body.Plan, TrialDays = body.TrialDays, Modules = body.Modules,
            MaxHotels = body.MaxHotels, MaxUsers = body.MaxUsers, MaxRooms = body.MaxRooms, MaxBookings = body.MaxBookings,
            StorageLimit = body.StorageLimit, ApiCallsLimit = body.ApiCallsLimit, SmsCredits = body.SmsCredits,
            EmailLimit = body.EmailLimit, WhatsappCredits = body.WhatsappCredits, MaxAiTokens = body.MaxAiTokens,
        });

        await LogAsync("CREATE_TENANT", "Business", business.Id, $"Created tenant: {business.Name}",
            newValues: new { name = business.Name, email = owner.Email });

        return StatusCode(201, ApiResponse<object>.Ok(new
        {
            business,
            owner = new { id = owner.Id, email = owner.Email, name = owner.Name },
            generatedPassword = password,
        }, $"Tenant \"{business.Name}\" created successfully"));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var owner = await _db.Users.Where(u => u.Id == tenant.OwnerId)
            .Select(u => new { u.Id, u.Name, u.Email, u.LastLogin, u.IsActive }).FirstOrDefaultAsync();
        var tenantUsers = await _db.Users.Where(u => u.BusinessId == id && u.IsActive)
            .Select(u => new { u.Id, u.Name, u.Email, u.Role, u.LastLogin }).ToListAsync();
        var subscription = await _db.Subscriptions.Where(s => s.BusinessId == id).Include(s => s.Plan)
            .OrderByDescending(s => s.CreatedAt).FirstOrDefaultAsync();
        var modules = await _db.TenantModules.Where(m => m.BusinessId == id).ToListAsync();

        var counts = new
        {
            reviews = await _db.Reviews.CountAsync(r => r.BusinessId == id),
            tenantUsers = await _db.Users.CountAsync(u => u.BusinessId == id),
            syncLogs = await _db.SyncLogs.CountAsync(s => s.BusinessId == id),
            aiReplies = await _db.AiReplyHistories.CountAsync(a => a.BusinessId == id),
        };

        var stats = await _tenants.GetTenantStatsAsync(id);

        var tenantDto = new
        {
            tenant.Id, tenant.Name, tenant.Slug, tenant.Industry, tenant.OwnerId, tenant.LogoUrl, tenant.IsActive,
            tenant.Plan, tenant.Status, tenant.Phone, tenant.Email, tenant.Website, tenant.Address, tenant.Country,
            tenant.State, tenant.City, tenant.GstNumber, tenant.PlaceId, tenant.Timezone, tenant.Currency, tenant.Language,
            tenant.BrandColor, tenant.Theme, tenant.TrialEndsAt, tenant.ExpiresAt, tenant.GracePeriodEnd,
            tenant.SuspendedAt, tenant.SuspendReason,
            tenant.MaxHotels, tenant.MaxUsers, tenant.MaxRooms, tenant.MaxBookings, tenant.StorageLimit,
            tenant.ApiCallsLimit, tenant.SmsCredits, tenant.EmailLimit, tenant.WhatsappCredits, tenant.MaxAiTokens,
            tenant.CreatedAt, tenant.UpdatedAt,
            owner,
            tenantUsers,
            subscription,
            modules,
            // Per-tenant API/channel credential config isn't modeled yet
            // (Phase 2 core console defers per-channel OTA management).
            apiConfigs = Array.Empty<object>(),
            _count = counts,
        };

        return Ok(ApiResponse<object>.Ok(new { business = tenantDto, stats }));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateTenantRequest body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var oldSnapshot = new
        {
            tenant.Name, tenant.Email, tenant.Phone, tenant.Website, tenant.Address, tenant.Country, tenant.State,
            tenant.City, tenant.GstNumber, tenant.PlaceId, tenant.LogoUrl, tenant.Timezone, tenant.Currency,
            tenant.Language, tenant.BrandColor, tenant.Theme, tenant.Plan, tenant.Status, tenant.TrialEndsAt, tenant.ExpiresAt,
        };

        if (!string.IsNullOrEmpty(body.Name)) tenant.Name = body.Name;
        if (!string.IsNullOrEmpty(body.Email)) tenant.Email = body.Email;
        if (!string.IsNullOrEmpty(body.Phone)) tenant.Phone = body.Phone;
        if (!string.IsNullOrEmpty(body.Website)) tenant.Website = body.Website;
        if (!string.IsNullOrEmpty(body.Address)) tenant.Address = body.Address;
        if (!string.IsNullOrEmpty(body.Country)) tenant.Country = body.Country;
        if (!string.IsNullOrEmpty(body.State)) tenant.State = body.State;
        if (!string.IsNullOrEmpty(body.City)) tenant.City = body.City;
        if (!string.IsNullOrEmpty(body.GstNumber)) tenant.GstNumber = body.GstNumber;
        if (!string.IsNullOrEmpty(body.PlaceId)) tenant.PlaceId = body.PlaceId;
        if (!string.IsNullOrEmpty(body.LogoUrl)) tenant.LogoUrl = body.LogoUrl;
        if (!string.IsNullOrEmpty(body.Timezone)) tenant.Timezone = body.Timezone;
        if (!string.IsNullOrEmpty(body.Currency)) tenant.Currency = body.Currency;
        if (!string.IsNullOrEmpty(body.Language)) tenant.Language = body.Language;
        if (!string.IsNullOrEmpty(body.BrandColor)) tenant.BrandColor = body.BrandColor;
        if (!string.IsNullOrEmpty(body.Theme)) tenant.Theme = body.Theme;
        if (!string.IsNullOrEmpty(body.Plan)) tenant.Plan = body.Plan;
        if (!string.IsNullOrEmpty(body.Status)) tenant.Status = body.Status;
        if (body.TrialEndsAt.HasValue) tenant.TrialEndsAt = body.TrialEndsAt;
        if (body.ExpiresAt.HasValue) tenant.ExpiresAt = body.ExpiresAt;
        tenant.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        await LogAsync("UPDATE_TENANT", "Business", tenant.Id, $"Updated tenant: {tenant.Name}", oldSnapshot, body);

        return Ok(ApiResponse<object>.Ok(tenant));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        tenant.DeletedAt = DateTime.UtcNow;
        tenant.IsActive = false;
        tenant.Status = "deleted";

        var suffix = $"deleted_{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}_";
        var tenantUsers = await _db.Users.Where(u => u.BusinessId == tenant.Id).ToListAsync();
        foreach (var u in tenantUsers)
        {
            u.IsActive = false;
            u.Email = $"{suffix}{u.Email}";
        }

        await _db.SaveChangesAsync();

        await LogAsync("DELETE_TENANT", "Business", tenant.Id,
            $"Deleted tenant: {tenant.Name} ({tenantUsers.Count} user account(s) deactivated)");

        return Ok(ApiResponse.Ok("Tenant deleted"));
    }

    [HttpPost("{id}/suspend")]
    public async Task<IActionResult> Suspend(string id, [FromBody] SuspendTenantRequest? body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        await _tenants.SuspendTenantAsync(id, body?.Reason);
        await LogAsync("SUSPEND_TENANT", "Business", tenant.Id, $"Suspended tenant: {tenant.Name}. Reason: {body?.Reason ?? ""}");

        return Ok(ApiResponse.Ok("Tenant suspended"));
    }

    [HttpPost("{id}/activate")]
    public async Task<IActionResult> Activate(string id)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        await _tenants.ActivateTenantAsync(id);
        await LogAsync("ACTIVATE_TENANT", "Business", tenant.Id, $"Activated tenant: {tenant.Name}");

        return Ok(ApiResponse.Ok("Tenant activated"));
    }

    [HttpPost("{id}/impersonate")]
    public async Task<IActionResult> Impersonate(string id, [FromServices] JwtService jwt)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var owner = await _db.Users.FirstOrDefaultAsync(u => u.Id == tenant.OwnerId);
        if (owner == null) return NotFound(ApiResponse<object?>.Fail("Tenant owner not found"));

        var token = jwt.SignUserToken(new UserTokenPayload(owner.Id, owner.Email, owner.Name, owner.Role, tenant.Id));

        await LogAsync("IMPERSONATE_TENANT", "Business", tenant.Id, $"Impersonating tenant: {tenant.Name} as {owner.Email}");

        return Ok(ApiResponse<object>.Ok(new
        {
            token,
            user = new { id = owner.Id, email = owner.Email, name = owner.Name, role = owner.Role },
            business = new { id = tenant.Id, name = tenant.Name },
        }, "Impersonating " + owner.Email + " — this token expires in 7 days"));
    }

    [HttpPut("{id}/limits")]
    public async Task<IActionResult> UpdateLimits(string id, [FromBody] UpdateLimitsRequest body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        if (body.MaxHotels.HasValue) tenant.MaxHotels = body.MaxHotels.Value;
        if (body.MaxUsers.HasValue) tenant.MaxUsers = body.MaxUsers.Value;
        if (body.MaxRooms.HasValue) tenant.MaxRooms = body.MaxRooms.Value;
        if (body.MaxBookings.HasValue) tenant.MaxBookings = body.MaxBookings.Value;
        if (body.StorageLimit.HasValue) tenant.StorageLimit = body.StorageLimit.Value;
        if (body.ApiCallsLimit.HasValue) tenant.ApiCallsLimit = body.ApiCallsLimit.Value;
        if (body.SmsCredits.HasValue) tenant.SmsCredits = body.SmsCredits.Value;
        if (body.EmailLimit.HasValue) tenant.EmailLimit = body.EmailLimit.Value;
        if (body.WhatsappCredits.HasValue) tenant.WhatsappCredits = body.WhatsappCredits.Value;
        if (body.MaxAiTokens.HasValue) tenant.MaxAiTokens = body.MaxAiTokens.Value;
        tenant.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        await LogAsync("UPDATE_LIMITS", "Business", tenant.Id, $"Updated limits for: {tenant.Name}", newValues: body);

        return Ok(ApiResponse.Ok("Limits updated"));
    }

    [HttpPut("{id}/modules")]
    public async Task<IActionResult> UpdateModules(string id, [FromBody] UpdateModulesRequest body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        await _tenants.UpdateModulesAsync(id, body.Modules.Select(m => (m.Module, m.IsEnabled)).ToList());
        return Ok(ApiResponse.Ok("Modules updated"));
    }

    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(string id)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var owner = await _db.Users.FirstOrDefaultAsync(u => u.Id == tenant.OwnerId);
        if (owner == null) return NotFound(ApiResponse<object?>.Fail("Tenant owner not found"));

        var newPassword = TenantService.GenerateSecurePassword();
        owner.Password = BCrypt.Net.BCrypt.HashPassword(newPassword, 12);
        await _db.SaveChangesAsync();

        await LogAsync("RESET_PASSWORD", "User", owner.Id, $"Reset password for owner of: {tenant.Name}");

        return Ok(ApiResponse<object>.Ok(new { newPassword, ownerEmail = owner.Email }, "Password reset — share securely with the tenant owner"));
    }

    [HttpGet("{id}/users")]
    public async Task<IActionResult> GetUsers(string id)
    {
        var users = await _db.Users.Where(u => u.BusinessId == id).OrderByDescending(u => u.CreatedAt)
            .Select(u => new { u.Id, u.Name, u.Email, u.Role, u.IsActive, u.LastLogin, u.CreatedAt }).ToListAsync();
        return Ok(ApiResponse<object>.Ok(new { users }));
    }

    [HttpPost("{id}/users")]
    public async Task<IActionResult> CreateUser(string id, [FromBody] CreateTenantUserRequest body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var role = string.IsNullOrEmpty(body.Role) ? "STAFF" : body.Role;
        if (string.IsNullOrWhiteSpace(body.Name) || body.Name.Length < 2 || string.IsNullOrWhiteSpace(body.Email) || !ValidRoles.Contains(role))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        if (await _db.Users.AnyAsync(u => u.Email == body.Email))
            return Conflict(ApiResponse<object?>.Fail("Email already registered"));

        var plainPassword = !string.IsNullOrEmpty(body.Password) ? body.Password : TenantService.GenerateSecurePassword();
        var user = new User
        {
            Id = IdGen.NewId(), Name = body.Name, Email = body.Email,
            Password = BCrypt.Net.BCrypt.HashPassword(plainPassword, 12), Role = role, BusinessId = tenant.Id, IsActive = true,
        };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        await LogAsync("CREATE_TENANT_USER", "User", user.Id, $"Added user {user.Email} to tenant: {tenant.Name}",
            newValues: new { name = user.Name, email = user.Email, role = user.Role });

        return StatusCode(201, ApiResponse<object>.Ok(new
        {
            user = new { user.Id, user.Name, user.Email, user.Role, user.IsActive, user.LastLogin, user.CreatedAt },
            generatedPassword = plainPassword,
        }));
    }

    [HttpPut("{id}/users/{userId}")]
    public async Task<IActionResult> UpdateUser(string id, string userId, [FromBody] UpdateTenantUserRequest body)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == id);
        if (user == null) return NotFound(ApiResponse<object?>.Fail("User not found"));

        if (body.Role != null && !ValidRoles.Contains(body.Role)) return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        if (!string.IsNullOrEmpty(body.Name)) user.Name = body.Name;
        if (!string.IsNullOrEmpty(body.Email)) user.Email = body.Email;
        if (!string.IsNullOrEmpty(body.Role)) user.Role = body.Role;
        if (body.IsActive.HasValue) user.IsActive = body.IsActive.Value;
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        await LogAsync("UPDATE_TENANT_USER", "User", user.Id, $"Updated user {user.Email}", newValues: body);

        return Ok(ApiResponse<object>.Ok(new { user = new { user.Id, user.Name, user.Email, user.Role, user.IsActive, user.LastLogin, user.CreatedAt } }));
    }

    [HttpDelete("{id}/users/{userId}")]
    public async Task<IActionResult> DeactivateUser(string id, string userId)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == id);
        if (user == null) return NotFound(ApiResponse<object?>.Fail("User not found"));

        if (user.Id == tenant.OwnerId) return BadRequest(ApiResponse<object?>.Fail("Cannot remove the tenant owner"));

        user.IsActive = false;
        await _db.SaveChangesAsync();

        await LogAsync("DEACTIVATE_TENANT_USER", "User", user.Id, $"Deactivated user {user.Email} on tenant: {tenant.Name}");

        return Ok(ApiResponse.Ok("User deactivated"));
    }

    [HttpPost("{id}/users/{userId}/reset-password")]
    public async Task<IActionResult> ResetUserPassword(string id, string userId)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.BusinessId == id);
        if (user == null) return NotFound(ApiResponse<object?>.Fail("User not found"));

        var newPassword = TenantService.GenerateSecurePassword();
        user.Password = BCrypt.Net.BCrypt.HashPassword(newPassword, 12);
        await _db.SaveChangesAsync();

        await LogAsync("RESET_TENANT_USER_PASSWORD", "User", user.Id, $"Reset password for user {user.Email}");

        return Ok(ApiResponse<object>.Ok(new { newPassword }));
    }

    [HttpGet("{id}/audit")]
    public async Task<IActionResult> GetAudit(string id)
    {
        var logs = await _db.AuditLogs.Where(l => l.BusinessId == id).OrderByDescending(l => l.CreatedAt).Take(100).ToListAsync();
        return Ok(ApiResponse<object>.Ok(new { logs }));
    }

    [HttpGet("{id}/properties")]
    public async Task<IActionResult> GetProperties(string id)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var properties = await _blobs.GetListAsync<PropertyModel>(id, "properties");
        var activeId = await _blobs.GetActivePropertyIdAsync(id);
        return Ok(ApiResponse<object>.Ok(new { properties, activeId }));
    }

    [HttpPost("{id}/properties")]
    public async Task<IActionResult> CreateProperty(string id, [FromBody] TenantPropertyRequest body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));
        if (string.IsNullOrWhiteSpace(body.Name)) return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var properties = await _blobs.GetListAsync<PropertyModel>(id, "properties");
        var property = new PropertyModel
        {
            Id = IdGen.NewId(),
            Name = body.Name,
            PropertyType = body.PropertyType ?? "hotel",
            StarRating = body.StarRating ?? "",
            Address = body.Address ?? "",
            City = body.City ?? "",
            State = body.State ?? "",
            Country = body.Country ?? "",
            Phone = body.Phone ?? "",
            Email = body.Email ?? "",
            Website = body.Website ?? "",
            Description = body.Description ?? "",
            ManagerName = body.ManagerName ?? "",
            ManagerTitle = body.ManagerTitle ?? "",
            AiInstructions = body.AiInstructions ?? "",
            CreatedAt = DateTime.UtcNow.ToString("o"),
        };
        properties.Add(property);
        await _blobs.SaveListAsync(id, "properties", properties);
        if (properties.Count == 1) await _blobs.SetActivePropertyIdAsync(id, property.Id);

        await LogAsync("CREATE_PROPERTY", "Property", property.Id, $"Added property \"{property.Name}\" to tenant: {tenant.Name}", newValues: body);

        return StatusCode(201, ApiResponse<object>.Ok(property));
    }

    [HttpPut("{id}/properties/{propertyId}")]
    public async Task<IActionResult> UpdateProperty(string id, string propertyId, [FromBody] TenantPropertyRequest body)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var properties = await _blobs.GetListAsync<PropertyModel>(id, "properties");
        var property = properties.FirstOrDefault(p => p.Id == propertyId);
        if (property == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        if (body.Name != null) property.Name = body.Name;
        if (body.PropertyType != null) property.PropertyType = body.PropertyType;
        if (body.StarRating != null) property.StarRating = body.StarRating;
        if (body.Address != null) property.Address = body.Address;
        if (body.City != null) property.City = body.City;
        if (body.State != null) property.State = body.State;
        if (body.Country != null) property.Country = body.Country;
        if (body.Phone != null) property.Phone = body.Phone;
        if (body.Email != null) property.Email = body.Email;
        if (body.Website != null) property.Website = body.Website;
        if (body.Description != null) property.Description = body.Description;
        if (body.ManagerName != null) property.ManagerName = body.ManagerName;
        if (body.ManagerTitle != null) property.ManagerTitle = body.ManagerTitle;
        if (body.AiInstructions != null) property.AiInstructions = body.AiInstructions;

        await _blobs.SaveListAsync(id, "properties", properties);

        await LogAsync("UPDATE_PROPERTY", "Property", property.Id, $"Updated property \"{property.Name}\" on tenant: {tenant.Name}", newValues: body);

        return Ok(ApiResponse<object>.Ok(property));
    }

    [HttpDelete("{id}/properties/{propertyId}")]
    public async Task<IActionResult> DeleteProperty(string id, string propertyId)
    {
        var tenant = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.DeletedAt == null);
        if (tenant == null) return NotFound(ApiResponse<object?>.Fail("Tenant not found"));

        var properties = await _blobs.GetListAsync<PropertyModel>(id, "properties");
        var property = properties.FirstOrDefault(p => p.Id == propertyId);
        if (property == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        properties.Remove(property);
        await _blobs.SaveListAsync(id, "properties", properties);

        var activeId = await _blobs.GetActivePropertyIdAsync(id);
        if (activeId == property.Id && properties.Count > 0) await _blobs.SetActivePropertyIdAsync(id, properties[0].Id);

        await LogAsync("DELETE_PROPERTY", "Property", property.Id, $"Removed property \"{property.Name}\" from tenant: {tenant.Name}");

        return Ok(ApiResponse.Ok("Property deleted"));
    }
}
