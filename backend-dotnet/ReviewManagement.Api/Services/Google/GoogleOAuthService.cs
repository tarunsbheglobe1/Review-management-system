using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Services.Google;

// Real port of GoogleService.ts — full OAuth (Business Profile API) with a
// Places API (API-key-only) fallback for tenants who haven't connected
// OAuth, or whose Business Profile access is restricted. Every HTTP call
// here hits the real Google endpoints; nothing is stubbed. It only starts
// actually returning data once real credentials (Client ID/Secret and/or
// Places API key) are configured via Super Admin Settings → Google.
public class GoogleCredentials
{
    public string ApiKey { get; set; } = "";
    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
    public string PlaceId { get; set; } = "";
    public string AccountId { get; set; } = "";
    public string LocationId { get; set; } = "";
}

public class GoogleSyncResult
{
    public int NewReviews { get; set; }
    public int UpdatedReviews { get; set; }
    public int TotalSynced { get; set; }
    public string Source { get; set; } = "none"; // business_profile | places_api | none
    public string? Error { get; set; }
}

public record GoogleAccountInfo(string Name, string AccountName, string Type);
public record GoogleLocationInfo(string Name, string? Title, string? LocationName, string? PlaceId);

public class GoogleOAuthService
{
    private const string PlacesDetailsUrl = "https://maps.googleapis.com/maps/api/place/details/json";
    private const string BusinessApiBase = "https://mybusiness.googleapis.com/v4";
    private const string AccountMgmtBase = "https://mybusinessaccountmanagement.googleapis.com/v1";
    private const string BusinessInfoBase = "https://mybusinessbusinessinformation.googleapis.com/v1";
    private const string GoogleTokenUrl = "https://oauth2.googleapis.com/token";
    private const string OAuthAuthBase = "https://accounts.google.com/o/oauth2/v2/auth";
    private const string OAuthScopes = "https://www.googleapis.com/auth/business.manage";

    private static readonly Dictionary<string, int> StarToInt = new()
    {
        ["ONE"] = 1, ["TWO"] = 2, ["THREE"] = 3, ["FOUR"] = 4, ["FIVE"] = 5,
    };

    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<GoogleOAuthService> _logger;

    public GoogleOAuthService(AppDbContext db, IHttpClientFactory httpClientFactory, ILogger<GoogleOAuthService> logger)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    private static string RatingToSentiment(int rating) => rating >= 4 ? "POSITIVE" : rating <= 2 ? "NEGATIVE" : "NEUTRAL";
    private static bool IsPlaceholder(string? v) => string.IsNullOrEmpty(v) || v.Contains("your_") || v.Contains("your-");

    // ── Credentials ──────────────────────────────────────────────────────

    public async Task<GoogleCredentials> GetCredentialsAsync(string? businessId = null)
    {
        var globalRow = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "google");
        var globalData = globalRow != null ? JsonNode.Parse(globalRow.Data)?.AsObject() : null;

        var placeId = "";
        var accountId = "";
        var locationId = "";
        if (!string.IsNullOrEmpty(businessId))
        {
            var biz = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.PlaceId).FirstOrDefaultAsync();
            placeId = biz ?? "";

            var auth = await _db.GoogleAuths.FirstOrDefaultAsync(a => a.BusinessId == businessId);
            accountId = auth?.AccountId ?? "";
            locationId = auth?.LocationId ?? "";
        }

        return new GoogleCredentials
        {
            ApiKey = globalData?["apiKey"]?.ToString() ?? "",
            ClientId = globalData?["clientId"]?.ToString() ?? "",
            ClientSecret = globalData?["clientSecret"]?.ToString() ?? "",
            PlaceId = placeId,
            AccountId = accountId,
            LocationId = locationId,
        };
    }

    // ── OAuth ────────────────────────────────────────────────────────────

    public async Task<string?> BuildAuthUrlAsync(string redirectUri, string? state = null)
    {
        var creds = await GetCredentialsAsync();
        if (string.IsNullOrEmpty(creds.ClientId)) return null;

        var query = new Dictionary<string, string?>
        {
            ["client_id"] = creds.ClientId,
            ["redirect_uri"] = redirectUri,
            ["response_type"] = "code",
            ["scope"] = OAuthScopes,
            ["access_type"] = "offline",
            ["prompt"] = "consent",
        };
        if (state != null) query["state"] = state;

        return OAuthAuthBase + "?" + string.Join("&", query.Select(kv => $"{Uri.EscapeDataString(kv.Key)}={Uri.EscapeDataString(kv.Value ?? "")}"));
    }

    public record TokenResponse(string AccessToken, string? RefreshToken, int ExpiresIn);

    public async Task<TokenResponse> ExchangeCodeAsync(string code, string redirectUri)
    {
        var creds = await GetCredentialsAsync();
        if (string.IsNullOrEmpty(creds.ClientId) || string.IsNullOrEmpty(creds.ClientSecret))
            throw new InvalidOperationException("Google OAuth credentials not configured. Add Client ID and Client Secret in Settings.");

        var client = _httpClientFactory.CreateClient();
        var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["code"] = code,
            ["client_id"] = creds.ClientId,
            ["client_secret"] = creds.ClientSecret,
            ["redirect_uri"] = redirectUri,
            ["grant_type"] = "authorization_code",
        });

        var response = await client.PostAsync(GoogleTokenUrl, form);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode) throw new InvalidOperationException($"Google token exchange failed: {body}");

        var json = JsonNode.Parse(body)!.AsObject();
        return new TokenResponse(json["access_token"]!.ToString(), json["refresh_token"]?.ToString(), (int)json["expires_in"]!.GetValue<double>());
    }

    public async Task<TokenResponse> RefreshTokenAsync(string refreshToken)
    {
        var creds = await GetCredentialsAsync();
        if (string.IsNullOrEmpty(creds.ClientId) || string.IsNullOrEmpty(creds.ClientSecret))
            throw new InvalidOperationException("Google OAuth credentials not configured.");

        var client = _httpClientFactory.CreateClient();
        var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["refresh_token"] = refreshToken,
            ["client_id"] = creds.ClientId,
            ["client_secret"] = creds.ClientSecret,
        });

        var response = await client.PostAsync(GoogleTokenUrl, form);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode) throw new InvalidOperationException($"Google token refresh failed: {body}");

        var json = JsonNode.Parse(body)!.AsObject();
        return new TokenResponse(json["access_token"]!.ToString(), null, (int)json["expires_in"]!.GetValue<double>());
    }

    public async Task<string?> GetValidAccessTokenAsync(string businessId)
    {
        var auth = await _db.GoogleAuths.FirstOrDefaultAsync(a => a.BusinessId == businessId);
        if (auth?.RefreshToken == null) return null;

        var isExpired = auth.ExpiresAt == null || auth.ExpiresAt < DateTime.UtcNow.AddMinutes(5);
        if (!isExpired && auth.AccessToken != null) return auth.AccessToken;

        try
        {
            var tokens = await RefreshTokenAsync(auth.RefreshToken);
            auth.AccessToken = tokens.AccessToken;
            auth.ExpiresAt = DateTime.UtcNow.AddSeconds(tokens.ExpiresIn);
            await _db.SaveChangesAsync();
            return tokens.AccessToken;
        }
        catch (Exception err)
        {
            _logger.LogError("Google token refresh failed: {Error}", err.Message);
            return null;
        }
    }

    // ── Account & Location Discovery ─────────────────────────────────────

    public async Task<List<GoogleAccountInfo>> FetchAccountsAsync(string accessToken)
    {
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);
        var response = await client.GetAsync($"{AccountMgmtBase}/accounts");
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode) throw new InvalidOperationException($"Failed to fetch Google accounts: {body}");

        var json = JsonNode.Parse(body)?.AsObject();
        var accounts = json?["accounts"]?.AsArray() ?? new JsonArray();
        return accounts.Select(a => new GoogleAccountInfo(
            a?["name"]?.ToString() ?? "", a?["accountName"]?.ToString() ?? "", a?["type"]?.ToString() ?? ""
        )).ToList();
    }

    public async Task<List<GoogleLocationInfo>> FetchLocationsAsync(string accountName, string accessToken)
    {
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);

        // Try the newer Business Information API first (paginated).
        try
        {
            var all = new List<GoogleLocationInfo>();
            string? pageToken = null;
            do
            {
                var url = $"{BusinessInfoBase}/{accountName}/locations?pageSize=100&readMask=name,title,metadata" + (pageToken != null ? $"&pageToken={Uri.EscapeDataString(pageToken)}" : "");
                var response = await client.GetAsync(url);
                if (!response.IsSuccessStatusCode) throw new InvalidOperationException(await response.Content.ReadAsStringAsync());

                var json = JsonNode.Parse(await response.Content.ReadAsStringAsync())?.AsObject();
                var locations = json?["locations"]?.AsArray() ?? new JsonArray();
                foreach (var l in locations)
                    all.Add(new GoogleLocationInfo(l?["name"]?.ToString() ?? "", l?["title"]?.ToString(), null, l?["metadata"]?["placeId"]?.ToString()));
                pageToken = json?["nextPageToken"]?.ToString();
            } while (!string.IsNullOrEmpty(pageToken));

            if (all.Count > 0)
            {
                _logger.LogInformation("Fetched {Count} location(s) via Business Information API", all.Count);
                return all;
            }
        }
        catch (Exception err)
        {
            _logger.LogWarning("Business Information API locations failed: {Error} — trying legacy API", err.Message);
        }

        // Fallback to legacy mybusiness.googleapis.com/v4.
        try
        {
            var all = new List<GoogleLocationInfo>();
            string? pageToken = null;
            do
            {
                var url = $"{BusinessApiBase}/{accountName}/locations?pageSize=100" + (pageToken != null ? $"&pageToken={Uri.EscapeDataString(pageToken)}" : "");
                var response = await client.GetAsync(url);
                if (!response.IsSuccessStatusCode) throw new InvalidOperationException(await response.Content.ReadAsStringAsync());

                var json = JsonNode.Parse(await response.Content.ReadAsStringAsync())?.AsObject();
                var locations = json?["locations"]?.AsArray() ?? new JsonArray();
                foreach (var l in locations)
                    all.Add(new GoogleLocationInfo(l?["name"]?.ToString() ?? "", l?["title"]?.ToString(), l?["locationName"]?.ToString(), null));
                pageToken = json?["nextPageToken"]?.ToString();
            } while (!string.IsNullOrEmpty(pageToken));

            return all;
        }
        catch (Exception err)
        {
            _logger.LogWarning("Legacy Business API locations also failed: {Error}", err.Message);
            return new List<GoogleLocationInfo>();
        }
    }

    private async Task SaveDiscoveredCredentialsAsync(string businessId, string accountId, string locationId)
    {
        var existing = await _db.GoogleAuths.FirstOrDefaultAsync(a => a.BusinessId == businessId);
        if (existing != null) { existing.AccountId = accountId; existing.LocationId = locationId; }
        else _db.GoogleAuths.Add(new GoogleAuth { Id = IdGen.NewId(), BusinessId = businessId, AccountId = accountId, LocationId = locationId });
        await _db.SaveChangesAsync();
        _logger.LogInformation("Saved discovered credentials for business {BusinessId} — accountId: {AccountId}, locationId: {LocationId}", businessId, accountId, locationId);
    }

    // ── Business Profile API ─────────────────────────────────────────────

    private record BusinessReview(string Name, string? ReviewId, string ReviewerName, string? ReviewerPhoto, string StarRating, string? Comment, DateTime CreateTime, DateTime UpdateTime);

    private async Task<List<BusinessReview>> FetchBusinessReviewsAsync(string accountId, string locationId, string accessToken)
    {
        var normAccount = accountId.TrimStart('/');
        var normLocation = locationId.TrimStart('/');
        var name = $"{normAccount}/{normLocation}";

        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);

        var all = new List<BusinessReview>();
        string? pageToken = null;
        do
        {
            var url = $"{BusinessApiBase}/{name}/reviews?pageSize=50" + (pageToken != null ? $"&pageToken={Uri.EscapeDataString(pageToken)}" : "");
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
                throw new GoogleApiException(response.StatusCode, body);

            var json = JsonNode.Parse(body)?.AsObject();
            foreach (var r in json?["reviews"]?.AsArray() ?? new JsonArray())
                all.Add(ParseBusinessReview(r!.AsObject()));
            pageToken = json?["nextPageToken"]?.ToString();
        } while (!string.IsNullOrEmpty(pageToken));

        return all;
    }

    private async Task<List<BusinessReview>> FetchReviewsViaInfoApiAsync(string locationName, string accessToken)
    {
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);

        var all = new List<BusinessReview>();
        string? pageToken = null;
        do
        {
            var url = $"{BusinessInfoBase}/{locationName}/reviews?pageSize=50" + (pageToken != null ? $"&pageToken={Uri.EscapeDataString(pageToken)}" : "");
            var response = await client.GetAsync(url);
            if (!response.IsSuccessStatusCode) throw new InvalidOperationException(await response.Content.ReadAsStringAsync());

            var json = JsonNode.Parse(await response.Content.ReadAsStringAsync())?.AsObject();
            foreach (var r in json?["reviews"]?.AsArray() ?? new JsonArray())
                all.Add(ParseBusinessReview(r!.AsObject()));
            pageToken = json?["nextPageToken"]?.ToString();
        } while (!string.IsNullOrEmpty(pageToken));

        return all;
    }

    private static BusinessReview ParseBusinessReview(JsonObject r) => new(
        r["name"]?.ToString() ?? "",
        r["reviewId"]?.ToString(),
        r["reviewer"]?["displayName"]?.ToString() ?? "Anonymous Guest",
        r["reviewer"]?["profilePhotoUrl"]?.ToString(),
        r["starRating"]?.ToString() ?? "THREE",
        r["comment"]?.ToString(),
        DateTime.TryParse(r["createTime"]?.ToString(), out var ct) ? ct : DateTime.UtcNow,
        DateTime.TryParse(r["updateTime"]?.ToString(), out var ut) ? ut : DateTime.UtcNow
    );

    public async Task PostReplyToGoogleAsync(string businessId, string reviewName, string replyText)
    {
        var accessToken = await GetValidAccessTokenAsync(businessId);
        if (accessToken == null) throw new InvalidOperationException("Not authenticated with Google. Reconnect in Integrations.");

        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);
        var response = await client.PutAsync($"{BusinessApiBase}/{reviewName}/reply",
            new StringContent(JsonNode.Parse($"{{\"comment\":{System.Text.Json.JsonSerializer.Serialize(replyText)}}}")!.ToJsonString(),
                System.Text.Encoding.UTF8, "application/json"));

        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Google reply failed: {await response.Content.ReadAsStringAsync()}");
    }

    // ── Places API (fallback) ────────────────────────────────────────────

    private record PlacesReview(string AuthorName, string? ProfilePhotoUrl, int Rating, string? Text, long Time);

    private async Task<List<PlacesReview>> FetchPlacesReviewsAsync(string placeId, string apiKey)
    {
        async Task<List<PlacesReview>> FetchSort(string sort)
        {
            var client = _httpClientFactory.CreateClient();
            var url = $"{PlacesDetailsUrl}?place_id={Uri.EscapeDataString(placeId)}&fields=name,rating,user_ratings_total,reviews&key={Uri.EscapeDataString(apiKey)}&reviews_sort={sort}";
            var response = await client.GetAsync(url);
            var json = JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();

            var status = json["status"]?.ToString();
            if (status != "OK")
                throw new InvalidOperationException($"Google Places API error: {status}{(json["error_message"] != null ? " — " + json["error_message"] : "")}");

            var reviews = json["result"]?["reviews"]?.AsArray() ?? new JsonArray();
            return reviews.Select(r => new PlacesReview(
                r?["author_name"]?.ToString() ?? "Anonymous Guest", r?["profile_photo_url"]?.ToString(),
                (int)(r?["rating"]?.GetValue<double>() ?? 3), r?["text"]?.ToString(), (long)(r?["time"]?.GetValue<double>() ?? 0)
            )).ToList();
        }

        var newest = await FetchSort("newest");
        List<PlacesReview> relevant;
        try { relevant = await FetchSort("most_relevant"); } catch { relevant = new(); }

        var seen = new HashSet<string>();
        var merged = new List<PlacesReview>();
        foreach (var r in newest.Concat(relevant))
        {
            var key = $"{r.Time}_{r.AuthorName}";
            if (seen.Add(key)) merged.Add(r);
        }
        return merged;
    }

    // ── Upsert helpers ────────────────────────────────────────────────────

    private async Task<string> UpsertBusinessReviewAsync(BusinessReview review, string businessId)
    {
        var rating = StarToInt.GetValueOrDefault(review.StarRating, 3);
        var googleReviewId = review.Name.Split('/').LastOrDefault() ?? review.ReviewId ?? IdGen.NewId();

        var existing = await _db.Reviews.FirstOrDefaultAsync(r => r.GoogleReviewId == googleReviewId);
        if (existing == null)
        {
            var created = new Entities.Review
            {
                Id = IdGen.NewId(), BusinessId = businessId, GoogleReviewId = googleReviewId,
                ReviewerName = review.ReviewerName, ReviewerPhotoUrl = review.ReviewerPhoto, Rating = rating,
                Text = review.Comment ?? "", Sentiment = RatingToSentiment(rating), SentimentScore = rating / 5.0,
                PublishedAt = review.CreateTime, IsNew = true, IsSynced = true,
                GoogleReviewUrl = $"https://search.google.com/local/reviews?placeid={googleReviewId}",
            };
            _db.Reviews.Add(created);
            await _db.SaveChangesAsync();

            if (rating <= 2)
            {
                _db.Notifications.Add(new Notification
                {
                    Id = IdGen.NewId(), BusinessId = businessId, Type = "NEGATIVE_REVIEW",
                    Title = $"⚠️ New {rating}-star review",
                    Message = $"{review.ReviewerName} left a {rating}-star review that needs attention.",
                    ReviewId = created.Id,
                });
                await _db.SaveChangesAsync();
            }

            await AutoGenerateDraftReplyAsync(businessId, created.Id, review.Comment ?? "", rating, review.ReviewerName);
            return "new";
        }

        if (existing.Text != (review.Comment ?? "") || existing.UpdatedAt < review.UpdateTime)
        {
            existing.Text = review.Comment ?? "";
            existing.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            return "updated";
        }

        return "unchanged";
    }

    private async Task<string> UpsertPlacesReviewAsync(PlacesReview review, string placeId, string businessId)
    {
        var authorSlug = new string(review.AuthorName.Where(c => char.IsLetterOrDigit(c) || c == '_').ToArray());
        if (authorSlug.Length > 30) authorSlug = authorSlug[..30];
        var googleReviewId = $"places_{placeId}_{review.Time}_{authorSlug}";
        var publishedAt = DateTimeOffset.FromUnixTimeSeconds(review.Time).UtcDateTime;

        if (await _db.Reviews.AnyAsync(r => r.GoogleReviewId == googleReviewId)) return "unchanged";

        var created = new Entities.Review
        {
            Id = IdGen.NewId(), BusinessId = businessId, GoogleReviewId = googleReviewId,
            ReviewerName = review.AuthorName, ReviewerPhotoUrl = review.ProfilePhotoUrl, Rating = review.Rating,
            Text = review.Text ?? "", Sentiment = RatingToSentiment(review.Rating), SentimentScore = review.Rating / 5.0,
            PublishedAt = publishedAt, IsNew = true, IsSynced = true,
        };
        _db.Reviews.Add(created);
        await _db.SaveChangesAsync();

        if (review.Rating <= 2)
        {
            _db.Notifications.Add(new Notification
            {
                Id = IdGen.NewId(), BusinessId = businessId, Type = "NEGATIVE_REVIEW",
                Title = $"⚠️ New {review.Rating}-star review",
                Message = $"{review.AuthorName} left a {review.Rating}-star review that needs attention.",
                ReviewId = created.Id,
            });
            await _db.SaveChangesAsync();
        }

        return "new";
    }

    // Simplified from Node's autoGenerateForReview: skips the per-tenant
    // "ai.autoReply" config gate (TenantSettings isn't modeled in this port)
    // and always drafts a template reply for a brand-new review, feeding the
    // existing Automation "pending AI replies" queue. Non-critical — failures
    // are swallowed, same as Node's fire-and-forget .catch(() => {}).
    private async Task AutoGenerateDraftReplyAsync(string businessId, string reviewId, string reviewText, int rating, string reviewerName)
    {
        try
        {
            var businessName = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.Name).FirstOrDefaultAsync() ?? "our business";
            var result = Services.AiTemplateService.GenerateReply("professional", rating, businessName);

            _db.AiReplyHistories.Add(new AiReplyHistory
            {
                Id = IdGen.NewId(), BusinessId = businessId, ReviewId = reviewId, Channel = "google",
                GeneratedReply = result.Reply, Tone = "professional", Model = result.Model, WasUsed = false,
            });
            await _db.SaveChangesAsync();
        }
        catch { /* non-critical */ }
    }

    // ── Main sync ──────────────────────────────────────────────────────────

    public async Task<GoogleSyncResult> SyncReviewsAsync(string businessId)
    {
        var creds = await GetCredentialsAsync(businessId);

        if (string.IsNullOrEmpty(creds.ApiKey) && string.IsNullOrEmpty(creds.PlaceId))
        {
            return new GoogleSyncResult { Source = "none", Error = "Google API Key and Place ID are required. Configure them in Settings first." };
        }

        var newReviews = 0;
        var updatedReviews = 0;
        var totalSynced = 0;

        var accessToken = await GetValidAccessTokenAsync(businessId);

        if (IsPlaceholder(creds.AccountId)) creds.AccountId = "";
        if (IsPlaceholder(creds.LocationId)) creds.LocationId = "";

        if (accessToken != null && (string.IsNullOrEmpty(creds.AccountId) || string.IsNullOrEmpty(creds.LocationId)))
        {
            try
            {
                _logger.LogInformation("accountId/locationId not configured — scanning accounts for a location matching this tenant's Place ID...");
                var accounts = await FetchAccountsAsync(accessToken);

                (string accountId, string locationId)? matched = null;
                foreach (var account in accounts)
                {
                    var locations = await FetchLocationsAsync(account.Name, accessToken);
                    var match = !string.IsNullOrEmpty(creds.PlaceId) ? locations.FirstOrDefault(l => l.PlaceId == creds.PlaceId) : null;
                    if (match != null)
                    {
                        var parts = match.Name.Split('/');
                        matched = (account.Name, string.Join("/", parts.TakeLast(2)));
                        break;
                    }
                }

                if (matched.HasValue)
                {
                    creds.AccountId = matched.Value.accountId;
                    creds.LocationId = matched.Value.locationId;
                    await SaveDiscoveredCredentialsAsync(businessId, creds.AccountId, creds.LocationId);
                    _logger.LogInformation("Auto-discovered matching location: accountId={AccountId}, locationId={LocationId}", creds.AccountId, creds.LocationId);
                }
                else
                {
                    _logger.LogWarning("Connected Google account has no location matching this tenant's Place ID ({PlaceId}) — falling back to Places API.", creds.PlaceId);
                }
            }
            catch (Exception err)
            {
                _logger.LogWarning("Auto-discovery of account/location failed: {Error}", err.Message);
            }
        }

        if (accessToken != null && !string.IsNullOrEmpty(creds.AccountId) && !string.IsNullOrEmpty(creds.LocationId))
        {
            try
            {
                _logger.LogInformation("Syncing via Google Business Profile API...");
                var reviews = await FetchBusinessReviewsAsync(creds.AccountId, creds.LocationId, accessToken);

                foreach (var review in reviews)
                {
                    var result = await UpsertBusinessReviewAsync(review, businessId);
                    if (result == "new") newReviews++;
                    if (result == "updated") updatedReviews++;
                    totalSynced++;
                }

                _logger.LogInformation("Business Profile sync done: {New} new, {Updated} updated, {Total} total", newReviews, updatedReviews, totalSynced);

                if (totalSynced > 0) return new GoogleSyncResult { NewReviews = newReviews, UpdatedReviews = updatedReviews, TotalSynced = totalSynced, Source = "business_profile" };
                _logger.LogWarning("Business Profile API returned 0 reviews — falling back to Places API in case this location's review access is restricted");
            }
            catch (GoogleApiException err) when (err.StatusCode == System.Net.HttpStatusCode.Forbidden && err.Message.Contains("SERVICE_DISABLED") && !string.IsNullOrEmpty(creds.LocationId))
            {
                _logger.LogInformation("mybusiness.googleapis.com disabled — trying Business Information API for reviews...");
                try
                {
                    var reviews = await FetchReviewsViaInfoApiAsync(creds.LocationId, accessToken);
                    foreach (var review in reviews)
                    {
                        var result = await UpsertBusinessReviewAsync(review, businessId);
                        if (result == "new") newReviews++;
                        if (result == "updated") updatedReviews++;
                        totalSynced++;
                    }
                    if (totalSynced > 0)
                        return new GoogleSyncResult { NewReviews = newReviews, UpdatedReviews = updatedReviews, TotalSynced = totalSynced, Source = "business_profile" };
                }
                catch (Exception infoErr)
                {
                    _logger.LogWarning("Business Information API reviews also failed: {Error}", infoErr.Message);
                }
            }
            catch (Exception err)
            {
                _logger.LogWarning("Business Profile API failed, falling back to Places API: {Error}", err.Message);
            }
        }

        if (!string.IsNullOrEmpty(creds.PlaceId) && !string.IsNullOrEmpty(creds.ApiKey))
        {
            try
            {
                _logger.LogInformation("Syncing via Google Places API (fallback)...");
                var reviews = await FetchPlacesReviewsAsync(creds.PlaceId, creds.ApiKey);

                foreach (var review in reviews)
                {
                    var result = await UpsertPlacesReviewAsync(review, creds.PlaceId, businessId);
                    if (result == "new") newReviews++;
                    totalSynced++;
                }

                _logger.LogInformation("Places API sync done: {New} new, {Total} total", newReviews, totalSynced);

                return new GoogleSyncResult
                {
                    NewReviews = newReviews, UpdatedReviews = updatedReviews, TotalSynced = totalSynced, Source = "places_api",
                    Error = totalSynced > 0
                        ? $"Synced {totalSynced} reviews via Google Places API (max ~10 per sync). To access ALL reviews, request Business Profile API access at developers.google.com/my-business/content/prereqs"
                        : null,
                };
            }
            catch (Exception err)
            {
                _logger.LogError("Places API sync failed: {Error}", err.Message);
                return new GoogleSyncResult { Source = "none", Error = err.Message };
            }
        }

        return new GoogleSyncResult { Source = "none", Error = "No valid Google credentials found. Add your API Key and Place ID in Settings." };
    }
}

public class GoogleApiException : Exception
{
    public System.Net.HttpStatusCode StatusCode { get; }
    public GoogleApiException(System.Net.HttpStatusCode statusCode, string message) : base(message) { StatusCode = statusCode; }
}
