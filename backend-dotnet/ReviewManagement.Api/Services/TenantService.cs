using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services;

public class TenantCreationException : Exception
{
    public TenantCreationException(string message) : base(message) { }
}

public class CreateTenantInput
{
    public string CompanyName { get; set; } = "";
    public string OwnerName { get; set; } = "";
    public string Email { get; set; } = "";
    public string? Password { get; set; }
    public string? Phone { get; set; }
    public string? GstNumber { get; set; }
    public string? PlaceId { get; set; }
    // Booking.com per-tenant integration isn't modeled yet (Phase 2 core
    // console defers per-channel OTA config) — accepted for API-shape parity
    // with the Node create-tenant form but intentionally not acted on.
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

public class TenantStats
{
    public int TotalReviews { get; set; }
    public int TotalUsers { get; set; }
    public int ReviewsThisMonth { get; set; }
    public int AiTokensUsed { get; set; }
    public int StorageUsedMb { get; set; } = 0;
    public DateTime? LastSyncAt { get; set; }
}

public class TenantService
{
    private static readonly string[] DefaultModules = { "review_management", "ai_replies", "analytics", "automation", "notifications" };
    private static readonly Random Rng = new();

    private readonly AppDbContext _db;

    public TenantService(AppDbContext db)
    {
        _db = db;
    }

    public static string GenerateSlug(string name)
    {
        var slug = System.Text.RegularExpressions.Regex.Replace(name.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
        return slug.Length > 50 ? slug[..50] : slug;
    }

    public async Task<string> MakeSlugUniqueAsync(string baseSlug)
    {
        var slug = baseSlug;
        var i = 1;
        while (await _db.Businesses.AnyAsync(b => b.Slug == slug))
            slug = $"{baseSlug}-{i++}";
        return slug;
    }

    public static string GenerateSecurePassword(int length = 16)
    {
        const string charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
        var chars = new char[length];
        for (var i = 0; i < length; i++) chars[i] = charset[Rng.Next(charset.Length)];
        return new string(chars);
    }

    public async Task<(Business Business, User Owner, string Password)> CreateTenantAsync(CreateTenantInput input)
    {
        var plainPassword = !string.IsNullOrEmpty(input.Password) ? input.Password : GenerateSecurePassword();
        var hashedPassword = BCrypt.Net.BCrypt.HashPassword(plainPassword, 12);
        var slug = await MakeSlugUniqueAsync(GenerateSlug(input.CompanyName));

        var trialDays = input.TrialDays ?? 14;
        var trialEndsAt = DateTime.UtcNow.AddDays(trialDays);

        var owner = new User
        {
            Id = IdGen.NewId(),
            Email = input.Email,
            Name = input.OwnerName,
            Password = hashedPassword,
            Role = "OWNER",
            Phone = input.Phone,
            IsActive = true,
        };
        _db.Users.Add(owner);

        var business = new Business
        {
            Id = IdGen.NewId(),
            Name = input.CompanyName,
            Slug = slug,
            OwnerId = owner.Id,
            Phone = input.Phone,
            Email = input.Email,
            Website = input.Website,
            Address = input.Address,
            Country = input.Country,
            State = input.State,
            City = input.City,
            GstNumber = input.GstNumber,
            PlaceId = input.PlaceId,
            LogoUrl = input.LogoUrl,
            Timezone = input.Timezone ?? "UTC",
            Currency = input.Currency ?? "USD",
            Language = input.Language ?? "en",
            Plan = input.Plan ?? "trial",
            Status = "trial",
            TrialEndsAt = trialEndsAt,
            IsActive = true,
            MaxHotels = input.MaxHotels ?? 1,
            MaxUsers = input.MaxUsers ?? 5,
            MaxRooms = input.MaxRooms ?? 50,
            MaxBookings = input.MaxBookings ?? 1000,
            StorageLimit = input.StorageLimit ?? 1024,
            ApiCallsLimit = input.ApiCallsLimit ?? 10000,
            SmsCredits = input.SmsCredits ?? 0,
            EmailLimit = input.EmailLimit ?? 1000,
            WhatsappCredits = input.WhatsappCredits ?? 0,
            MaxAiTokens = input.MaxAiTokens ?? 100000,
        };
        _db.Businesses.Add(business);
        owner.BusinessId = business.Id;

        var modulesToEnable = (input.Modules?.Count > 0 ? input.Modules : DefaultModules.ToList()).Distinct().ToList();
        foreach (var module in modulesToEnable)
        {
            _db.TenantModules.Add(new TenantModule { Id = IdGen.NewId(), BusinessId = business.Id, Module = module, IsEnabled = true });
        }

        var freePlan = await _db.Plans.FirstOrDefaultAsync(p => p.Slug == "free" && p.IsActive);
        if (freePlan != null)
        {
            _db.Subscriptions.Add(new Subscription
            {
                Id = IdGen.NewId(), BusinessId = business.Id, PlanId = freePlan.Id, Status = "trial",
                TrialEndsAt = trialEndsAt, CurrentPeriodStart = DateTime.UtcNow, CurrentPeriodEnd = trialEndsAt,
            });
        }

        await _db.SaveChangesAsync();

        return (business, owner, plainPassword);
    }

    public async Task SuspendTenantAsync(string id, string? reason)
    {
        var business = await _db.Businesses.FirstAsync(b => b.Id == id);
        business.Status = "suspended";
        business.IsActive = false;
        business.SuspendedAt = DateTime.UtcNow;
        business.SuspendReason = string.IsNullOrEmpty(reason) ? "Suspended by administrator" : reason;
        await _db.SaveChangesAsync();
    }

    public async Task ActivateTenantAsync(string id)
    {
        var business = await _db.Businesses.FirstAsync(b => b.Id == id);
        business.Status = "active";
        business.IsActive = true;
        business.SuspendedAt = null;
        business.SuspendReason = null;
        await _db.SaveChangesAsync();
    }

    public async Task<TenantStats> GetTenantStatsAsync(string id)
    {
        var monthStart = new DateTime(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        var totalReviews = await _db.Reviews.CountAsync(r => r.BusinessId == id);
        var reviewsThisMonth = await _db.Reviews.CountAsync(r => r.BusinessId == id && r.CreatedAt >= monthStart);
        var totalUsers = await _db.Users.CountAsync(u => u.BusinessId == id && u.IsActive);
        var aiTokensUsed = await _db.AiReplyHistories.Where(a => a.BusinessId == id).SumAsync(a => (int?)a.TokensUsed) ?? 0;
        var lastSync = await _db.SyncLogs.Where(s => s.BusinessId == id).OrderByDescending(s => s.StartedAt).FirstOrDefaultAsync();

        return new TenantStats
        {
            TotalReviews = totalReviews,
            TotalUsers = totalUsers,
            ReviewsThisMonth = reviewsThisMonth,
            AiTokensUsed = aiTokensUsed,
            LastSyncAt = lastSync?.CompletedAt,
        };
    }

    public async Task UpdateModulesAsync(string businessId, List<(string Module, bool IsEnabled)> modules)
    {
        foreach (var (module, isEnabled) in modules)
        {
            var existing = await _db.TenantModules.FirstOrDefaultAsync(m => m.BusinessId == businessId && m.Module == module);
            if (existing != null) { existing.IsEnabled = isEnabled; existing.UpdatedAt = DateTime.UtcNow; }
            else _db.TenantModules.Add(new TenantModule { Id = IdGen.NewId(), BusinessId = businessId, Module = module, IsEnabled = isEnabled });
        }
        await _db.SaveChangesAsync();
    }
}
