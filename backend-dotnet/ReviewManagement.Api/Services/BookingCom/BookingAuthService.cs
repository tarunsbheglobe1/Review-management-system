using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using System.Text;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Services.BookingCom;

public class BookingAuthException : Exception
{
    public BookingAuthException(string message) : base(message) { }
}

public record BookingRefreshable(string ClientId, string ClientSecret);
public record ResolvedBookingAuth(string BaseUrl, string AuthHeader, string BookingHotelId, BookingRefreshable? Refreshable = null);

// Resolves the effective base URL + auth header (Basic or Bearer, depending
// on which type of machine account is configured) for a hotel's Booking.com
// connection, decrypting stored credentials on demand. Credentials never
// leave this class decrypted.
public class BookingAuthService
{
    private readonly AppDbContext _db;
    private readonly EncryptionService _encryption;
    private readonly BookingTokenAuthService _tokenAuth;

    public BookingAuthService(AppDbContext db, EncryptionService encryption, BookingTokenAuthService tokenAuth)
    {
        _db = db;
        _encryption = encryption;
        _tokenAuth = tokenAuth;
    }

    public async Task<ResolvedBookingAuth> ResolveAuthAsync(string businessId, string hotelId)
    {
        var config = await _db.BookingComHotelConfigs
            .FirstOrDefaultAsync(c => c.BusinessId == businessId && c.HotelId == hotelId && c.DeletedAt == null);
        if (config == null) throw new BookingAuthException("No Booking.com configuration found for this hotel.");
        if (!config.ApiEnabled) throw new BookingAuthException("Booking.com integration is disabled for this hotel.");

        var (authHeader, refreshable) = await BuildAuthHeaderAsync(config);
        var baseUrl = !string.IsNullOrEmpty(config.ApiBaseUrl) ? config.ApiBaseUrl : "https://supply-xml.booking.com";

        return new ResolvedBookingAuth(baseUrl, authHeader, config.BookingHotelId, refreshable);
    }

    private async Task<(string authHeader, BookingRefreshable? refreshable)> BuildAuthHeaderAsync(BookingComHotelConfig config)
    {
        // Per-hotel Basic-auth override takes priority over any platform
        // default, token-based or not — a hotel with its own machine account
        // should never silently fall back to the platform's.
        if (!string.IsNullOrEmpty(config.CredentialsEncrypted))
        {
            var (username, password) = DecryptCredentials(config.CredentialsEncrypted);
            if (!string.IsNullOrEmpty(username) && !string.IsNullOrEmpty(password))
                return (BasicHeader(username, password), null);
        }

        var globalRow = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "bookingcom");
        var globalData = globalRow != null ? JsonNode.Parse(globalRow.Data)?.AsObject() : null;

        var globalClientId = globalData?["clientId"]?.ToString();
        var globalClientSecretEncrypted = globalData?["clientSecretEncrypted"]?.ToString();
        var globalCredentialsEncrypted = globalData?["credentialsEncrypted"]?.ToString();

        // Prefer token-based auth (Booking.com's newer, recommended scheme)
        // when a platform-wide client_id/client_secret is configured.
        if (!string.IsNullOrEmpty(globalClientId) && !string.IsNullOrEmpty(globalClientSecretEncrypted))
        {
            var clientSecret = _encryption.Decrypt(globalClientSecretEncrypted);
            var jwt = await _tokenAuth.GetJwtAsync(globalClientId, clientSecret);
            return ($"Bearer {jwt}", new BookingRefreshable(globalClientId, clientSecret));
        }

        if (!string.IsNullOrEmpty(globalCredentialsEncrypted))
        {
            var (username, password) = DecryptCredentials(globalCredentialsEncrypted);
            if (!string.IsNullOrEmpty(username) && !string.IsNullOrEmpty(password))
                return (BasicHeader(username, password), null);
        }

        throw new BookingAuthException(
            "No Booking.com machine account configured — set one for this property, or ask your platform admin to set the platform default in Global Settings.");
    }

    // Forces a fresh JWT (rate-limit-guarded) and rebuilds the Bearer header —
    // used for the "401 → refresh once → retry" path.
    public async Task<string> RefreshAuthHeaderAsync(BookingRefreshable refreshable)
    {
        var jwt = await _tokenAuth.ForceRefreshJwtAsync(refreshable.ClientId, refreshable.ClientSecret);
        return $"Bearer {jwt}";
    }

    private (string username, string password) DecryptCredentials(string encrypted)
    {
        var json = _encryption.Decrypt(encrypted);
        var obj = JsonNode.Parse(json)?.AsObject();
        return (obj?["username"]?.ToString() ?? "", obj?["password"]?.ToString() ?? "");
    }

    private static string BasicHeader(string username, string password) =>
        "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes($"{username}:{password}"));
}
