using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Services.TripAdvisor;

public enum TripAdvisorApiErrorCode { AuthFailed, RateLimited, Timeout, Network, ApiUnavailable, MalformedResponse, Unknown }

public class TripAdvisorApiException : Exception
{
    public TripAdvisorApiErrorCode Code { get; }
    public TripAdvisorApiException(string message, TripAdvisorApiErrorCode code) : base(message) { Code = code; }
}

public record TripAdvisorRawReview(
    string Id, string GuestName, string? Title, string ReviewText, int Rating, string? StayDate,
    bool IsEligibleForResponse, string SubmittedAt, string? ReplyText, string? ReplyTimestamp);

public record TripAdvisorConnectionTestResult(bool Ok, string Message);
public record TripAdvisorSearchResult(string Id, string Name, string? City, string? Country);

// Real port of tripadvisorApiClient.ts — genuine HTTP calls to TripAdvisor's
// Terra API (terra.tripadvisor.com). Read-only: Terra has no reply-
// submission endpoint, so submitReply only ever records locally.
public class TripAdvisorApiClient
{
    private const string BaseUrl = "https://terra.tripadvisor.com/api";
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(20);
    private const int PageSize = 25; // Terra's Location Reviews endpoint rejects size > 25
    private const int MaxPages = 10; // hard cap so a runaway pagination loop can't hammer the API indefinitely

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<TripAdvisorApiClient> _logger;

    public TripAdvisorApiClient(IHttpClientFactory httpClientFactory, ILogger<TripAdvisorApiClient> logger)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    private HttpClient NewClient(string apiKey)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = RequestTimeout;
        client.DefaultRequestHeaders.Add("Accept", "application/json");
        client.DefaultRequestHeaders.Add("X-API-KEY", apiKey);
        return client;
    }

    private TripAdvisorApiException ClassifyError(HttpResponseMessage? response, string body, Exception? inner = null)
    {
        if (response == null)
            return new TripAdvisorApiException($"Network error contacting TripAdvisor API: {inner?.Message ?? "unknown"}", TripAdvisorApiErrorCode.Network);

        var status = (int)response.StatusCode;
        var suffix = !string.IsNullOrEmpty(body) ? $" — TripAdvisor response: {(body.Length > 500 ? body[..500] : body)}" : " — TripAdvisor returned no response body.";

        return status switch
        {
            401 or 403 => new TripAdvisorApiException($"TripAdvisor authentication failed (HTTP {status}){suffix}", TripAdvisorApiErrorCode.AuthFailed),
            429 => new TripAdvisorApiException("TripAdvisor API rate limit exceeded (HTTP 429) — retry with backoff.", TripAdvisorApiErrorCode.RateLimited),
            >= 500 => new TripAdvisorApiException($"TripAdvisor API is currently unavailable (HTTP {status}){suffix}", TripAdvisorApiErrorCode.ApiUnavailable),
            _ => new TripAdvisorApiException($"TripAdvisor API error (HTTP {status}){suffix}", TripAdvisorApiErrorCode.Unknown),
        };
    }

    // title/text/owner_response.text are all arrays of {language, value, primary}
    // — pick the primary entry, falling back to the requested language, then the first entry present.
    private static string? PickTranslation(JsonArray? items, string language)
    {
        if (items == null || items.Count == 0) return null;
        foreach (var item in items) if (item?["primary"]?.GetValue<bool?>() == true) return item["value"]?.ToString();
        foreach (var item in items) if (item?["language"]?.ToString() == language) return item["value"]?.ToString();
        return items[0]?["value"]?.ToString();
    }

    private static TripAdvisorRawReview MapFeedReviewToRaw(JsonObject raw, string language)
    {
        var ownerResponse = raw["owner_response"]?.AsObject();
        var ownerText = PickTranslation(ownerResponse?["text"]?.AsArray(), language);
        var username = raw["user"]?["username"]?.ToString()?.Trim();
        var rating = raw["rating"]?.GetValue<double>() ?? 3;

        return new TripAdvisorRawReview(
            raw["id"]!.ToString(),
            !string.IsNullOrEmpty(username) ? username : "TripAdvisor Guest",
            PickTranslation(raw["title"]?.AsArray(), language),
            PickTranslation(raw["text"]?.AsArray(), language) ?? "",
            Math.Min(5, Math.Max(1, (int)Math.Round(rating))),
            raw["travel_date"]?.ToString(),
            true, // not reported by this API; owner_response presence is what actually tracks reply state
            raw["publish_ts"]?.ToString() ?? DateTime.UtcNow.ToString("o"),
            ownerText,
            ownerResponse?["publish_date"]?.ToString()
        );
    }

    private async Task<List<JsonObject>> CallGetLocationReviewsAsync(ResolvedTripAdvisorAuth auth)
    {
        var client = NewClient(auth.ApiKey);
        var all = new List<JsonObject>();
        var page = 1;

        try
        {
            while (true)
            {
                var url = $"{BaseUrl}/locations/{Uri.EscapeDataString(auth.PropertyId)}/reviews?language={Uri.EscapeDataString(auth.Language)}&sort_by=MOST_RECENT&page={page}&size={PageSize}" +
                    (auth.SinceDate != null ? $"&published_after_ts={Uri.EscapeDataString(auth.SinceDate)}" : "");

                var response = await client.GetAsync(url);
                var body = await response.Content.ReadAsStringAsync();
                if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

                var json = JsonNode.Parse(body)?.AsObject();
                var batch = json?["data"]?.AsArray() ?? new JsonArray();
                all.AddRange(batch.Select(r => r!.AsObject()));

                var pagination = json?["pagination"]?.AsObject();
                var totalPages = pagination?["total_pages"]?.GetValue<int?>();
                if (pagination == null || page >= totalPages || page >= MaxPages || batch.Count == 0) break;
                page++;
            }
            return all;
        }
        catch (Exception err) when (err is not TripAdvisorApiException)
        {
            throw ClassifyError(null, "", err);
        }
    }

    public async Task<List<TripAdvisorRawReview>> FetchAllGuestReviewsAsync(ResolvedTripAdvisorAuth auth)
    {
        var feedReviews = await CallGetLocationReviewsAsync(auth);
        _logger.LogInformation("[tripadvisor] fetchAllGuestReviews returning {Count} review(s) for location {PropertyId}{Since}",
            feedReviews.Count, auth.PropertyId, auth.SinceDate != null ? $" since {auth.SinceDate}" : "");
        return feedReviews.Select(r => MapFeedReviewToRaw(r, auth.Language)).ToList();
    }

    // TripAdvisor's Terra API has no reply-submission endpoint — replies are
    // recorded locally only, same pattern as Agoda/Expedia's read-only integrations.
    public Task SubmitReplyAsync(ResolvedTripAdvisorAuth auth, string reviewId, string replyText)
    {
        _logger.LogInformation("[tripadvisor] submitReply — TripAdvisor's Terra API has no reply-submission endpoint; recording locally only for review {ReviewId}.", reviewId);
        return Task.CompletedTask;
    }

    public async Task<TripAdvisorConnectionTestResult> TestConnectionAsync(ResolvedTripAdvisorAuth auth)
    {
        try
        {
            var reviews = await CallGetLocationReviewsAsync(auth);
            return new TripAdvisorConnectionTestResult(true, $"Connected to TripAdvisor for location {auth.PropertyId} ({reviews.Count} review(s) available).");
        }
        catch (Exception err)
        {
            return new TripAdvisorConnectionTestResult(false, err.Message);
        }
    }

    // GET /locations/search — how an admin finds a location's numeric id
    // before adding a property, rather than needing to already know it.
    public async Task<List<TripAdvisorSearchResult>> SearchLocationsAsync(ResolvedTripAdvisorGlobalAuth auth, string query, string? category)
    {
        var client = NewClient(auth.ApiKey);
        try
        {
            var url = $"{BaseUrl}/locations/search?query={Uri.EscapeDataString(query)}&size=10" + (category != null ? $"&category={Uri.EscapeDataString(category)}" : "");
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            var results = json?["data"]?.AsArray() ?? new JsonArray();

            return results.Select(item =>
            {
                var location = item?["location"]?.AsObject();
                var names = location?["names"]?.AsArray();
                var addresses = location?["addresses"]?.AsArray();
                var firstAddress = addresses?.Count > 0 ? addresses[0]?.AsObject() : null;
                return new TripAdvisorSearchResult(
                    location?["id"]?.ToString() ?? "",
                    PickTranslation(names, "en") ?? "",
                    firstAddress?["city"]?.ToString(),
                    firstAddress?["country_name"]?.ToString()
                );
            }).ToList();
        }
        catch (Exception err) when (err is not TripAdvisorApiException)
        {
            throw ClassifyError(null, "", err);
        }
    }
}
