using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Services.TripAdvisor;

public class TripAdvisorAuthException : Exception
{
    public TripAdvisorAuthException(string message) : base(message) { }
}

public record ResolvedTripAdvisorAuth(string PropertyId, string HotelId, string ApiKey, string Language, string? SinceDate);
public record ResolvedTripAdvisorGlobalAuth(string ApiKey, string Language);

// There is no per-property credential override for TripAdvisor — every
// property authenticates through the platform's Global Settings Partner
// API key, same platform-wide pattern as Expedia/Agoda.
public class TripAdvisorAuthService
{
    private const int InitialBackfillDays = 730;
    private const int IncrementalOverlapDays = 1;

    private readonly AppDbContext _db;
    private readonly EncryptionService _encryption;

    public TripAdvisorAuthService(AppDbContext db, EncryptionService encryption)
    {
        _db = db;
        _encryption = encryption;
    }

    private async Task<(string? apiKeyEncrypted, string language)> GetGlobalSettingsAsync()
    {
        var row = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "tripadvisor");
        if (row == null) return (null, "en");
        var data = JsonNode.Parse(row.Data)?.AsObject();
        return (data?["apiKeyEncrypted"]?.ToString(), data?["language"]?.ToString() is { Length: > 0 } lang ? lang : "en");
    }

    private static string FormatYyyyMmDd(DateTime d) => d.ToString("yyyy-MM-dd");

    private static string ComputeSinceDate(DateTime? lastSuccessfulSyncAt)
    {
        var since = lastSuccessfulSyncAt.HasValue
            ? lastSuccessfulSyncAt.Value.AddDays(-IncrementalOverlapDays)
            : DateTime.UtcNow.AddDays(-InitialBackfillDays);
        return FormatYyyyMmDd(since);
    }

    public async Task<ResolvedTripAdvisorAuth> ResolveAuthAsync(string businessId, string hotelId, bool fullResync = false)
    {
        var config = await _db.TripAdvisorPropertyConfigs.FirstOrDefaultAsync(c => c.BusinessId == businessId && c.HotelId == hotelId && c.DeletedAt == null);
        if (config == null) throw new TripAdvisorAuthException("No TripAdvisor configuration found for this property.");
        if (!config.ApiEnabled) throw new TripAdvisorAuthException("TripAdvisor integration is disabled for this property.");

        var (apiKeyEncrypted, language) = await GetGlobalSettingsAsync();
        if (string.IsNullOrEmpty(apiKeyEncrypted))
            throw new TripAdvisorAuthException("No TripAdvisor API key configured — ask your platform admin to set it in Global Settings.");

        return new ResolvedTripAdvisorAuth(config.PropertyId, hotelId, _encryption.Decrypt(apiKeyEncrypted), language,
            ComputeSinceDate(fullResync ? null : config.LastSuccessfulSyncAt));
    }

    // Location Search has no per-property scope — just the platform-wide key.
    public async Task<ResolvedTripAdvisorGlobalAuth> ResolveGlobalAuthAsync()
    {
        var (apiKeyEncrypted, language) = await GetGlobalSettingsAsync();
        if (string.IsNullOrEmpty(apiKeyEncrypted))
            throw new TripAdvisorAuthException("No TripAdvisor API key configured — ask your platform admin to set it in Global Settings.");

        return new ResolvedTripAdvisorGlobalAuth(_encryption.Decrypt(apiKeyEncrypted), language);
    }
}
