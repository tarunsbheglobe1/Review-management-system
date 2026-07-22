using System.Collections.Concurrent;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Services.BookingCom;

// Real port of bookingTokenAuth.ts — Booking.com's Connectivity Portal
// client_credentials token exchange for the newer token-based (Bearer)
// machine-account scheme. In-memory cache keyed by clientId, refreshed
// well before actual expiry, with a floor on forced-refresh frequency so a
// bad 401-retry loop can't blow through Booking.com's 30-exchanges/hour cap.
public class BookingTokenAuthService
{
    private const string TokenExchangeUrl = "https://connectivity-authentication.booking.com/token-based-authentication/exchange";
    private static readonly TimeSpan ExpiryBuffer = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan MinRefreshInterval = TimeSpan.FromMinutes(1);

    private record CachedToken(string Jwt, DateTime ExpiresAt, DateTime LastExchangeAt);

    private readonly ConcurrentDictionary<string, CachedToken> _cache = new();
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<BookingTokenAuthService> _logger;

    public BookingTokenAuthService(IHttpClientFactory httpClientFactory, ILogger<BookingTokenAuthService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    private async Task<CachedToken> ExchangeAsync(string clientId, string clientSecret)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(15);

        var payload = new JsonObject { ["grant_type"] = "client_credentials", ["client_id"] = clientId, ["client_secret"] = clientSecret };
        var response = await client.PostAsync(TokenExchangeUrl,
            new StringContent(payload.ToJsonString(), System.Text.Encoding.UTF8, "application/json"));
        var body = await response.Content.ReadAsStringAsync();

        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Booking.com token exchange failed (HTTP {(int)response.StatusCode}): {body}");

        var json = JsonNode.Parse(body)?.AsObject();
        var jwt = json?["jwt"]?.ToString();
        if (string.IsNullOrEmpty(jwt))
            throw new InvalidOperationException("Booking.com token exchange response was malformed (expected `jwt`).");

        var now = DateTime.UtcNow;
        var entry = new CachedToken(jwt, now.AddHours(1) - ExpiryBuffer, now);
        _cache[clientId] = entry;
        _logger.LogInformation("[bookingcom] Exchanged new token-based-auth JWT for client {ClientIdPrefix}…", clientId.Length > 8 ? clientId[..8] : clientId);
        return entry;
    }

    public async Task<string> GetJwtAsync(string clientId, string clientSecret)
    {
        if (_cache.TryGetValue(clientId, out var cached) && cached.ExpiresAt > DateTime.UtcNow) return cached.Jwt;
        var entry = await ExchangeAsync(clientId, clientSecret);
        return entry.Jwt;
    }

    public async Task<string> ForceRefreshJwtAsync(string clientId, string clientSecret)
    {
        if (_cache.TryGetValue(clientId, out var cached) && DateTime.UtcNow - cached.LastExchangeAt < MinRefreshInterval)
            return cached.Jwt;
        var entry = await ExchangeAsync(clientId, clientSecret);
        return entry.Jwt;
    }
}
