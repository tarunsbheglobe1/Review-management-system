namespace ReviewManagement.Api.Services.BookingCom;

public class BookingApiException : Exception
{
    public string? Code { get; }
    public BookingApiException(string message, string? code = null) : base(message) { Code = code; }
}

public record BookingConnectionTestResult(bool Ok, string Message);

// Stub: no real Booking.com Supply XML/Connectivity Portal credentials exist
// in this deployment (no live account was provided when this channel was
// built). Every method here is honest about that instead of returning fake
// data — BookingAuthService.ResolveAuthAsync still does the real work of
// validating/decrypting configured credentials, so "not configured" and
// "configured but no live API wired up" are correctly distinguished.
public class BookingApiClient
{
    private const string NotLiveMessage =
        "Booking.com live API calls aren't enabled in this deployment yet — credentials are stored, but no real Supply XML integration is wired up.";

    public Task<BookingConnectionTestResult> TestConnectionAsync(ResolvedBookingAuth auth) =>
        Task.FromResult(new BookingConnectionTestResult(false,
            $"Credentials for hotel {auth.BookingHotelId} are configured and decryptable, but {NotLiveMessage}"));

    public Task FetchReviewsAsync(ResolvedBookingAuth auth, string fromDate, int limit) =>
        throw new BookingApiException(NotLiveMessage);

    public Task FetchNextPageAsync(ResolvedBookingAuth auth, string cursor) =>
        throw new BookingApiException(NotLiveMessage);

    public Task FetchPropertyScoreAsync(ResolvedBookingAuth auth) =>
        throw new BookingApiException(NotLiveMessage);

    public Task SubmitReplyAsync(ResolvedBookingAuth auth, string reviewId, string replyText) =>
        throw new BookingApiException(NotLiveMessage);

    public Task<string> FetchReviewIframeAsync(ResolvedBookingAuth auth) =>
        throw new BookingApiException(NotLiveMessage);

    public Task FetchReviewAsync(ResolvedBookingAuth auth, string reviewId) =>
        throw new BookingApiException(NotLiveMessage);
}
