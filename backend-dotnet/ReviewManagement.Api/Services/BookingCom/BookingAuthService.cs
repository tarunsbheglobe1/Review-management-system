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

public record ResolvedBookingAuth(string BaseUrl, string AuthHeader, string BookingHotelId);

// Resolves the effective base URL + Basic-auth header for a hotel's
// Booking.com connection, decrypting stored credentials on demand.
// Phase: token-based (Bearer/Connectivity Portal) auth isn't implemented —
// no real deployment has those credentials yet, and it requires a live HTTP
// call to Booking.com's token endpoint. Basic-auth (username+password
// machine account, per-hotel or platform-wide) is fully real.
public class BookingAuthService
{
    private readonly AppDbContext _db;
    private readonly EncryptionService _encryption;

    public BookingAuthService(AppDbContext db, EncryptionService encryption)
    {
        _db = db;
        _encryption = encryption;
    }

    public async Task<ResolvedBookingAuth> ResolveAuthAsync(string businessId, string hotelId)
    {
        var config = await _db.BookingComHotelConfigs
            .FirstOrDefaultAsync(c => c.BusinessId == businessId && c.HotelId == hotelId && c.DeletedAt == null);
        if (config == null) throw new BookingAuthException("No Booking.com configuration found for this hotel.");
        if (!config.ApiEnabled) throw new BookingAuthException("Booking.com integration is disabled for this hotel.");

        var authHeader = await BuildAuthHeaderAsync(config);
        var baseUrl = !string.IsNullOrEmpty(config.ApiBaseUrl) ? config.ApiBaseUrl : "https://supply-xml.booking.com";

        return new ResolvedBookingAuth(baseUrl, authHeader, config.BookingHotelId);
    }

    private async Task<string> BuildAuthHeaderAsync(BookingComHotelConfig config)
    {
        // Per-hotel override takes priority over any platform default.
        if (!string.IsNullOrEmpty(config.CredentialsEncrypted))
        {
            var (username, password) = DecryptCredentials(config.CredentialsEncrypted);
            if (!string.IsNullOrEmpty(username) && !string.IsNullOrEmpty(password))
                return BasicHeader(username, password);
        }

        var globalRow = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "bookingcom");
        var globalData = globalRow != null ? JsonNode.Parse(globalRow.Data)?.AsObject() : null;

        var globalClientId = globalData?["clientId"]?.ToString();
        var globalClientSecretEncrypted = globalData?["clientSecretEncrypted"]?.ToString();
        var globalCredentialsEncrypted = globalData?["credentialsEncrypted"]?.ToString();

        if (!string.IsNullOrEmpty(globalClientId) && !string.IsNullOrEmpty(globalClientSecretEncrypted))
            throw new BookingAuthException(
                "This platform's Booking.com default uses token-based (Connectivity Portal) auth, which isn't implemented in this deployment yet — configure a username/password machine account for this hotel instead.");

        if (!string.IsNullOrEmpty(globalCredentialsEncrypted))
        {
            var (username, password) = DecryptCredentials(globalCredentialsEncrypted);
            if (!string.IsNullOrEmpty(username) && !string.IsNullOrEmpty(password))
                return BasicHeader(username, password);
        }

        throw new BookingAuthException(
            "No Booking.com machine account configured — set one for this property, or ask your platform admin to set the platform default in Global Settings.");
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
