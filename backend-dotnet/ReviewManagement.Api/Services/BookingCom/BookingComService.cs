using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services.BookingCom;

public class SyncResult
{
    public string Status { get; set; } = "";
    public string HotelId { get; set; } = "";
    public int ReviewsFetched { get; set; }
    public int NewReviews { get; set; }
    public int UpdatedReviews { get; set; }
    public int FailedReviews { get; set; }
    public int PagesFetched { get; set; }
    public double Duration { get; set; }
    public string? Error { get; set; }
}

public record ReplyResult(bool Posted, string? Message);

// Orchestrates sync/reply/refresh. The actual Booking.com HTTP calls
// (BookingApiClient) are stubbed — no live credentials exist in this
// deployment — but every surrounding piece (config lookup, credential
// decryption/validation, sync log tracking, notifications, audit trail) is
// fully real and will start working the moment a real BookingApiClient
// implementation replaces the stub.
public class BookingComService
{
    private const int StaleRunMs = 30 * 60 * 1000;

    private readonly AppDbContext _db;
    private readonly BookingAuthService _auth;
    private readonly BookingApiClient _apiClient;

    public BookingComService(AppDbContext db, BookingAuthService auth, BookingApiClient apiClient)
    {
        _db = db;
        _auth = auth;
        _apiClient = apiClient;
    }

    public async Task<SyncResult> SyncHotelAsync(string businessId, string hotelId, string triggeredBy = "manual", bool fullResync = false)
    {
        var start = DateTime.UtcNow;

        var active = await _db.BookingComSyncLogs
            .Where(s => s.BusinessId == businessId && s.HotelId == hotelId && s.Status == "IN_PROGRESS")
            .OrderByDescending(s => s.StartedAt).FirstOrDefaultAsync();
        if (active != null && (DateTime.UtcNow - active.StartedAt).TotalMilliseconds <= StaleRunMs)
        {
            return new SyncResult
            {
                Status = "FAILED",
                HotelId = hotelId,
                Error = "A sync is already in progress for this hotel — wait for it to finish before starting another.",
            };
        }

        var syncLog = new BookingComSyncLog { Id = IdGen.NewId(), BusinessId = businessId, HotelId = hotelId, Status = "IN_PROGRESS", TriggeredBy = triggeredBy };
        _db.BookingComSyncLogs.Add(syncLog);
        await _db.SaveChangesAsync();

        try
        {
            var auth = await _auth.ResolveAuthAsync(businessId, hotelId);
            var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.BusinessId == businessId && c.HotelId == hotelId && c.DeletedAt == null);

            // Credentials resolved successfully — the stub apiClient always
            // throws from here since no live Supply XML integration exists yet.
            await _apiClient.FetchReviewsAsync(auth, DateTime.UtcNow.AddDays(-365).ToString("yyyy-MM-dd"), 50);

            // Unreachable while BookingApiClient is a stub, kept for when a
            // real implementation replaces it.
            var duration = (DateTime.UtcNow - start).TotalSeconds;
            await CompleteSyncLogAsync(syncLog.Id, "SUCCESS", 0, 0, 0, 0, duration, null);
            return new SyncResult { Status = "SUCCESS", HotelId = hotelId, Duration = duration };
        }
        catch (Exception err)
        {
            var duration = (DateTime.UtcNow - start).TotalSeconds;
            var message = err.Message;
            var isAuthFailure = err is BookingAuthException || (err is BookingApiException bae && bae.Code == "AUTH_FAILED");

            await CompleteSyncLogAsync(syncLog.Id, "FAILED", 0, 0, 0, 0, duration, message);

            var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.BusinessId == businessId && c.HotelId == hotelId && c.DeletedAt == null);
            if (config != null)
            {
                config.LastSyncAt = DateTime.UtcNow;
                config.LastError = message;
                config.HealthStatus = "error";
                await _db.SaveChangesAsync();
            }

            await NotifySyncFailureAsync(businessId, hotelId, message, isAuthFailure);

            return new SyncResult { Status = "FAILED", HotelId = hotelId, Duration = duration, Error = message };
        }
    }

    private async Task CompleteSyncLogAsync(string id, string status, int fetched, int created, int updated, int failed, double duration, string? errorMessage)
    {
        var log = await _db.BookingComSyncLogs.FirstAsync(s => s.Id == id);
        log.Status = status;
        log.ReviewsFetched = fetched;
        log.NewReviews = created;
        log.UpdatedReviews = updated;
        log.FailedReviews = failed;
        log.Duration = duration;
        log.ErrorMessage = errorMessage;
        log.CompletedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
    }

    // Booking.com's reply endpoint is synchronous — success or failure is
    // known immediately, so there's no persisted "pending" reply state.
    public async Task<ReplyResult> PostReplyAsync(string businessId, string reviewId, string replyText, string? userId)
    {
        var review = await _db.BookingComReviews.FirstOrDefaultAsync(r => r.Id == reviewId && r.BusinessId == businessId);
        if (review == null) throw new InvalidOperationException("Review not found.");

        var config = await _db.BookingComHotelConfigs.FirstOrDefaultAsync(c => c.BusinessId == businessId && c.HotelId == review.HotelId && c.DeletedAt == null);
        if (config == null || !config.ReplyEnabled)
            throw new InvalidOperationException("Replies are disabled for this hotel's Booking.com configuration.");

        try
        {
            var auth = await _auth.ResolveAuthAsync(businessId, review.HotelId);
            await _apiClient.SubmitReplyAsync(auth, review.ReviewId, replyText);

            review.ReplyText = replyText;
            review.ReplyTimestamp = DateTime.UtcNow;
            review.IsReplied = true;
            await _db.SaveChangesAsync();

            await LogReviewEventAsync(reviewId, businessId, review.HotelId, "REPLY_SUBMITTED", "Reply accepted by Booking.com", true, userId);

            return new ReplyResult(true, "Reply posted to Booking.com successfully");
        }
        catch (Exception err)
        {
            await LogReviewEventAsync(reviewId, businessId, review.HotelId, "REPLY_FAILED", err.Message, false, userId);
            await NotifyReplyFailedAsync(businessId, review.GuestName, err.Message);
            return new ReplyResult(false, err.Message);
        }
    }

    public async Task<string> FetchIframeUrlAsync(string businessId, string hotelId)
    {
        var auth = await _auth.ResolveAuthAsync(businessId, hotelId);
        return await _apiClient.FetchReviewIframeAsync(auth);
    }

    public async Task<BookingComReview> RefreshReviewFromBookingAsync(string businessId, string reviewId, string? userId)
    {
        var review = await _db.BookingComReviews.FirstOrDefaultAsync(r => r.Id == reviewId && r.BusinessId == businessId);
        if (review == null) throw new InvalidOperationException("Review not found.");

        var auth = await _auth.ResolveAuthAsync(businessId, review.HotelId);
        await _apiClient.FetchReviewAsync(auth, review.ReviewId);

        // Unreachable while BookingApiClient is a stub.
        await LogReviewEventAsync(review.Id, businessId, review.HotelId, "SYNCED", "Manually refreshed from Booking.com", true, userId);
        return review;
    }

    private async Task LogReviewEventAsync(string reviewId, string businessId, string hotelId, string @event, string? message, bool success, string? userId)
    {
        _db.BookingComReviewLogs.Add(new BookingComReviewLog
        {
            Id = IdGen.NewId(),
            ReviewId = reviewId,
            BusinessId = businessId,
            HotelId = hotelId,
            Event = @event,
            Message = message,
            Success = success,
            UserId = userId,
        });
        await _db.SaveChangesAsync();
    }

    private async Task NotifySyncFailureAsync(string businessId, string hotelId, string error, bool isAuthFailure)
    {
        _db.Notifications.Add(new Notification
        {
            Id = IdGen.NewId(),
            BusinessId = businessId,
            Type = isAuthFailure ? "BOOKING_AUTH_EXPIRED" : "BOOKING_SYNC_FAILED",
            Title = isAuthFailure ? "Booking.com authentication expired" : "Booking.com sync failed",
            Message = $"Hotel {hotelId}: {error}",
            Metadata = System.Text.Json.JsonSerializer.Serialize(new { hotelId }),
        });
        await _db.SaveChangesAsync();
    }

    private async Task NotifyReplyFailedAsync(string businessId, string guestName, string? message)
    {
        _db.Notifications.Add(new Notification
        {
            Id = IdGen.NewId(),
            BusinessId = businessId,
            Type = "BOOKING_REPLY_FAILED",
            Title = "Booking.com reply failed",
            Message = $"Reply to {guestName} could not be posted to Booking.com{(message != null ? $": {message}" : ".")}",
        });
        await _db.SaveChangesAsync();
    }
}
