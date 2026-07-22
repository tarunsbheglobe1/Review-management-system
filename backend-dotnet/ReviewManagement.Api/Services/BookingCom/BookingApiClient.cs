using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Services.BookingCom;

public enum BookingApiErrorCode
{
    AuthFailed, InvalidHotelId, Timeout, Network, RateLimited, ApiUnavailable, MalformedResponse, ApiReportedError, Unknown,
}

public class BookingApiException : Exception
{
    public BookingApiErrorCode Code { get; }
    public BookingApiException(string message, BookingApiErrorCode code) : base(message) { Code = code; }
}

public record BookingRawReview(
    string ReviewId, string? ReservationId, JsonObject? Content, JsonObject? Scoring, JsonObject? Reviewer,
    JsonObject? Reply, string CreatedTimestamp, string LastChangeTimestamp);

public record BookingReviewsPage(List<BookingRawReview> Reviews, string? NextPage, JsonArray? Errors);
public record BookingPropertyScoreData(JsonObject Scores);
public record BookingConnectionTestResult(bool Ok, string Message);

// Real port of bookingApiClient.ts — actual HTTP calls to Booking.com's
// Guest Review API (supply-xml.booking.com). Every method here classifies
// failures the same way Node does (auth/invalid-hotel/timeout/rate-limit/
// server-error/malformed), and retries once on a 401 when the resolved auth
// is token-based (Bearer), refreshing the JWT first.
public class BookingApiClient
{
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(20);

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly BookingAuthService _auth;
    private readonly ILogger<BookingApiClient> _logger;

    public BookingApiClient(IHttpClientFactory httpClientFactory, BookingAuthService auth, ILogger<BookingApiClient> logger)
    {
        _httpClientFactory = httpClientFactory;
        _auth = auth;
        _logger = logger;
    }

    private HttpClient NewClient()
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = RequestTimeout;
        return client;
    }

    private static string DescribeBody(string body) => body.Length > 500 ? body[..500] : body;

    private BookingApiException ClassifyError(HttpResponseMessage? response, string body, Exception? inner = null)
    {
        if (response == null)
            return new BookingApiException($"Network error contacting Booking.com API: {inner?.Message ?? "unknown"}", BookingApiErrorCode.Network);

        var status = (int)response.StatusCode;
        var suffix = !string.IsNullOrEmpty(body) ? $" — Booking.com response: {DescribeBody(body)}" : " — Booking.com returned no response body.";

        return status switch
        {
            401 or 403 => new BookingApiException($"Booking.com authentication failed (HTTP {status}){suffix}", BookingApiErrorCode.AuthFailed),
            404 => new BookingApiException($"Booking Hotel ID or review not found (HTTP 404){suffix}", BookingApiErrorCode.InvalidHotelId),
            429 => new BookingApiException($"Booking.com API rate limit exceeded (HTTP 429){suffix}", BookingApiErrorCode.RateLimited),
            >= 500 => new BookingApiException($"Booking.com API is currently unavailable (HTTP {status}){suffix}", BookingApiErrorCode.ApiUnavailable),
            _ => new BookingApiException($"Booking.com API error (HTTP {status}){suffix}", BookingApiErrorCode.Unknown),
        };
    }

    private static void AssertNoApiErrors(JsonArray? errors)
    {
        if (errors != null && errors.Count > 0)
        {
            var message = string.Join("; ", errors.Select(e => e?["message"]?.ToString() ?? e?["code"]?.ToString() ?? e?.ToJsonString() ?? ""));
            throw new BookingApiException($"Booking.com API reported error(s): {message}", BookingApiErrorCode.ApiReportedError);
        }
    }

    // Runs `send` with the current auth header; if this is token-based
    // (Bearer) auth and Booking.com returns a 401, refreshes the JWT once
    // and retries — a cached token can go stale early even though it's
    // refreshed proactively before its known expiry.
    private async Task<HttpResponseMessage> SendWithAuthRetryAsync(ResolvedBookingAuth auth, Func<string, Task<HttpResponseMessage>> send)
    {
        var response = await send(auth.AuthHeader);
        if (response.StatusCode == System.Net.HttpStatusCode.Unauthorized && auth.Refreshable != null)
        {
            _logger.LogInformation("[bookingcom] 401 for hotel {HotelId} with token-based auth — refreshing JWT and retrying once", auth.BookingHotelId);
            var freshHeader = await _auth.RefreshAuthHeaderAsync(auth.Refreshable);
            response = await send(freshHeader);
        }
        return response;
    }

    private static BookingRawReview ParseRawReview(JsonObject r)
    {
        var reply = r["reply"]?.AsObject();
        // The single-review endpoint names this field `response` instead of
        // `reply` — normalize onto `reply` here so callers only deal with one name.
        if (reply == null && r["response"] != null) reply = r["response"]?.AsObject();

        return new BookingRawReview(
            r["review_id"]?.ToString() ?? "",
            r["reservation_id"]?.ToString(),
            r["content"]?.AsObject(),
            r["scoring"]?.AsObject(),
            r["reviewer"]?.AsObject(),
            reply,
            r["created_timestamp"]?.ToString() ?? "",
            r["last_change_timestamp"]?.ToString() ?? ""
        );
    }

    // GET /review-api/properties/{Hotel_ID}/reviews
    public async Task<BookingReviewsPage> FetchReviewsAsync(ResolvedBookingAuth auth, string? fromDate = null, int limit = 50)
    {
        try
        {
            var url = $"{auth.BaseUrl}/review-api/properties/{Uri.EscapeDataString(auth.BookingHotelId)}/reviews?limit={limit}" +
                (fromDate != null ? $"&from_date={Uri.EscapeDataString(fromDate)}" : "");

            var response = await SendWithAuthRetryAsync(auth, async header =>
            {
                var client = NewClient();
                var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.Add("Authorization", header);
                req.Headers.Add("Accept", "application/json");
                return await client.SendAsync(req);
            });

            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            var reviewsArray = json?["data"]?["reviews"]?.AsArray();
            if (reviewsArray == null)
                throw new BookingApiException("Booking.com reviews response was malformed (expected `data.reviews` array).", BookingApiErrorCode.MalformedResponse);

            var errors = json?["errors"]?.AsArray();
            AssertNoApiErrors(errors);

            return new BookingReviewsPage(reviewsArray.Select(r => ParseRawReview(r!.AsObject())).ToList(), json?["meta"]?["next_page"]?.ToString(), errors);
        }
        catch (Exception err)
        {
            var apiErr = err as BookingApiException ?? ClassifyError(null, "", err);
            _logger.LogWarning("[bookingcom] fetchReviews failed for hotel {HotelId}: {Error}", auth.BookingHotelId, apiErr.Message);
            throw apiErr;
        }
    }

    // Follows a `meta.next_page` URL verbatim (full URL returned by Booking.com).
    public async Task<BookingReviewsPage> FetchNextPageAsync(ResolvedBookingAuth auth, string nextPageUrl)
    {
        try
        {
            var response = await SendWithAuthRetryAsync(auth, async header =>
            {
                var client = NewClient();
                var req = new HttpRequestMessage(HttpMethod.Get, nextPageUrl);
                req.Headers.Add("Authorization", header);
                req.Headers.Add("Accept", "application/json");
                return await client.SendAsync(req);
            });

            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            var reviewsArray = json?["data"]?["reviews"]?.AsArray();
            if (reviewsArray == null)
                throw new BookingApiException("Booking.com paginated reviews response was malformed.", BookingApiErrorCode.MalformedResponse);

            var errors = json?["errors"]?.AsArray();
            AssertNoApiErrors(errors);

            return new BookingReviewsPage(reviewsArray.Select(r => ParseRawReview(r!.AsObject())).ToList(), json?["meta"]?["next_page"]?.ToString(), errors);
        }
        catch (Exception err)
        {
            var apiErr = err as BookingApiException ?? ClassifyError(null, "", err);
            _logger.LogWarning("[bookingcom] fetchNextPage failed for hotel {HotelId}: {Error}", auth.BookingHotelId, apiErr.Message);
            throw apiErr;
        }
    }

    // GET /review-api/properties/{Hotel_ID}/reviews/{Review_ID}
    public async Task<BookingRawReview> FetchReviewAsync(ResolvedBookingAuth auth, string reviewId)
    {
        try
        {
            var url = $"{auth.BaseUrl}/review-api/properties/{Uri.EscapeDataString(auth.BookingHotelId)}/reviews/{Uri.EscapeDataString(reviewId)}";
            var response = await SendWithAuthRetryAsync(auth, async header =>
            {
                var client = NewClient();
                var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.Add("Authorization", header);
                req.Headers.Add("Accept", "application/json");
                return await client.SendAsync(req);
            });

            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            AssertNoApiErrors(json?["errors"]?.AsArray());

            var data = json?["data"]?.AsObject();
            if (data == null) throw new BookingApiException("Booking.com single-review response was malformed.", BookingApiErrorCode.MalformedResponse);

            return ParseRawReview(data);
        }
        catch (Exception err)
        {
            var apiErr = err as BookingApiException ?? ClassifyError(null, "", err);
            _logger.LogWarning("[bookingcom] fetchReview({ReviewId}) failed: {Error}", reviewId, apiErr.Message);
            throw apiErr;
        }
    }

    // GET /review-api/properties/{Hotel_ID}/score
    public async Task<BookingPropertyScoreData> FetchPropertyScoreAsync(ResolvedBookingAuth auth)
    {
        try
        {
            var url = $"{auth.BaseUrl}/review-api/properties/{Uri.EscapeDataString(auth.BookingHotelId)}/score";
            var response = await SendWithAuthRetryAsync(auth, async header =>
            {
                var client = NewClient();
                var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.Add("Authorization", header);
                req.Headers.Add("Accept", "application/json");
                return await client.SendAsync(req);
            });

            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            AssertNoApiErrors(json?["errors"]?.AsArray());

            var scores = json?["data"]?["scores"]?.AsObject();
            if (scores == null) throw new BookingApiException("Booking.com score response was malformed.", BookingApiErrorCode.MalformedResponse);

            return new BookingPropertyScoreData(scores);
        }
        catch (Exception err)
        {
            var apiErr = err as BookingApiException ?? ClassifyError(null, "", err);
            _logger.LogWarning("[bookingcom] fetchPropertyScore failed for hotel {HotelId}: {Error}", auth.BookingHotelId, apiErr.Message);
            throw apiErr;
        }
    }

    // POST /review-api/properties/{Hotel_ID}/reviews/{Review_ID}
    public async Task SubmitReplyAsync(ResolvedBookingAuth auth, string reviewId, string replyText)
    {
        try
        {
            var url = $"{auth.BaseUrl}/review-api/properties/{Uri.EscapeDataString(auth.BookingHotelId)}/reviews/{Uri.EscapeDataString(reviewId)}";
            var payload = new JsonObject { ["reply"] = replyText };

            var response = await SendWithAuthRetryAsync(auth, async header =>
            {
                var client = NewClient();
                var req = new HttpRequestMessage(HttpMethod.Post, url)
                {
                    Content = new StringContent(payload.ToJsonString(), System.Text.Encoding.UTF8, "application/json"),
                };
                req.Headers.Add("Authorization", header);
                req.Headers.Add("Accept", "application/json");
                return await client.SendAsync(req);
            });

            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            AssertNoApiErrors(json?["errors"]?.AsArray());
        }
        catch (Exception err)
        {
            var apiErr = err as BookingApiException ?? ClassifyError(null, "", err);
            _logger.LogWarning("[bookingcom] submitReply failed for review {ReviewId}: {Error}", reviewId, apiErr.Message);
            throw apiErr;
        }
    }

    // GET /review-api/properties/{Hotel_ID}/reviews_iframe
    public async Task<string> FetchReviewIframeAsync(ResolvedBookingAuth auth)
    {
        try
        {
            var url = $"{auth.BaseUrl}/review-api/properties/{Uri.EscapeDataString(auth.BookingHotelId)}/reviews_iframe";
            var response = await SendWithAuthRetryAsync(auth, async header =>
            {
                var client = NewClient();
                var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.Add("Authorization", header);
                req.Headers.Add("Accept", "application/json");
                return await client.SendAsync(req);
            });

            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) throw ClassifyError(response, body);

            var json = JsonNode.Parse(body)?.AsObject();
            AssertNoApiErrors(json?["errors"]?.AsArray());

            var iframeUrl = json?["data"]?["iframe_url"]?.ToString();
            if (string.IsNullOrEmpty(iframeUrl))
                throw new BookingApiException("Booking.com iframe response was malformed (missing `data.iframe_url`).", BookingApiErrorCode.MalformedResponse);

            return iframeUrl;
        }
        catch (Exception err)
        {
            var apiErr = err as BookingApiException ?? ClassifyError(null, "", err);
            _logger.LogWarning("[bookingcom] fetchReviewIframe failed for hotel {HotelId}: {Error}", auth.BookingHotelId, apiErr.Message);
            throw apiErr;
        }
    }

    public async Task<BookingConnectionTestResult> TestConnectionAsync(ResolvedBookingAuth auth)
    {
        try
        {
            await FetchPropertyScoreAsync(auth);
            return new BookingConnectionTestResult(true, "Connection successful.");
        }
        catch (Exception err)
        {
            return new BookingConnectionTestResult(false, err.Message);
        }
    }
}
