using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services.Google;

namespace ReviewManagement.Api.Controllers;

public record ReplyRequest(string Text, bool? IsAiGenerated, bool? PostedToGoogle);

[ApiController]
[Route("api/reviews")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class ReviewsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ILogger<ReviewsController> _logger;
    private readonly GoogleOAuthService _google;

    public ReviewsController(AppDbContext db, ILogger<ReviewsController> logger, GoogleOAuthService google)
    {
        _db = db;
        _logger = logger;
        _google = google;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int page = 1, [FromQuery] int limit = 12, [FromQuery] string? search = null,
        [FromQuery] string? rating = null, [FromQuery] string? sentiment = null, [FromQuery] string? hasReply = null,
        [FromQuery] string sortBy = "publishedAt", [FromQuery] string sortOrder = "desc")
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));
        var skip = (page - 1) * limit;

        var query = _db.Reviews.Where(r => r.BusinessId == businessId);
        if (!string.IsNullOrEmpty(search))
            query = query.Where(r => r.ReviewerName.Contains(search) || r.Text.Contains(search));
        if (!string.IsNullOrEmpty(rating) && rating != "all" && int.TryParse(rating, out var ratingNum))
            query = query.Where(r => r.Rating == ratingNum);
        if (!string.IsNullOrEmpty(sentiment) && sentiment != "all")
        {
            var s = sentiment.ToUpperInvariant();
            query = query.Where(r => r.Sentiment == s);
        }
        if (hasReply == "true") query = query.Where(r => r.Reply != null);
        else if (hasReply == "false") query = query.Where(r => r.Reply == null);

        query = (sortBy, sortOrder) switch
        {
            ("rating", "asc") => query.OrderBy(r => r.Rating),
            ("rating", _) => query.OrderByDescending(r => r.Rating),
            ("createdAt", "asc") => query.OrderBy(r => r.CreatedAt),
            ("createdAt", _) => query.OrderByDescending(r => r.CreatedAt),
            (_, "asc") => query.OrderBy(r => r.PublishedAt),
            _ => query.OrderByDescending(r => r.PublishedAt),
        };

        var total = await query.CountAsync();
        var reviews = await query.Skip(skip).Take(limit).Include(r => r.Reply).ToListAsync();

        var ids = reviews.Select(r => r.Id).ToList();
        var aiReplies = ids.Count > 0
            ? await _db.AiReplyHistories.Where(a => a.Channel == "google" && ids.Contains(a.ReviewId))
                .OrderByDescending(a => a.CreatedAt).ToListAsync()
            : new List<AiReplyHistory>();
        var aiByReview = new Dictionary<string, List<AiReplyHistory>>();
        foreach (var ai in aiReplies)
        {
            if (!aiByReview.TryGetValue(ai.ReviewId, out var list)) { list = new(); aiByReview[ai.ReviewId] = list; }
            if (list.Count < 1) list.Add(ai);
        }

        var newIds = reviews.Where(r => r.IsNew).Select(r => r.Id).ToList();
        if (newIds.Count > 0)
        {
            await _db.Reviews.Where(r => newIds.Contains(r.Id) && r.BusinessId == businessId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.IsNew, false));
        }

        var data = reviews.Select(r => new
        {
            r.Id,
            r.BusinessId,
            r.GoogleReviewId,
            r.ReviewerName,
            r.ReviewerPhotoUrl,
            r.Rating,
            r.Text,
            r.PublishedAt,
            r.Sentiment,
            r.SentimentScore,
            Keywords = SafeParseJson(r.Keywords),
            r.GoogleReviewUrl,
            r.IsSynced,
            r.IsNew,
            r.CreatedAt,
            r.UpdatedAt,
            Reply = r.Reply,
            AiReplies = aiByReview.TryGetValue(r.Id, out var l) ? l : new List<AiReplyHistory>(),
        });

        return Ok(ApiResponse<object>.Ok(new
        {
            reviews = data,
            total,
            page,
            limit,
            totalPages = (int)Math.Ceiling((double)total / limit),
        }));
    }

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] string format = "csv")
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (format != "csv") return BadRequest(ApiResponse<object?>.Fail("Unsupported format. Use csv."));

        var reviews = await _db.Reviews.Where(r => r.BusinessId == businessId)
            .OrderByDescending(r => r.PublishedAt).Include(r => r.Reply).ToListAsync();

        string Escape(string s) => $"\"{s.Replace("\"", "\"\"")}\"";
        var header = "ID,Reviewer,Rating,Text,Date,Sentiment,Has Reply,Reply Text";
        var rows = reviews.Select(r => string.Join(",", new[]
        {
            r.Id, Escape(r.ReviewerName), r.Rating.ToString(), Escape(r.Text),
            r.PublishedAt.ToString("o"), r.Sentiment, r.Reply != null ? "Yes" : "No",
            r.Reply != null ? Escape(r.Reply.Text) : "",
        }));

        var csv = string.Join("\n", new[] { header }.Concat(rows));
        return File(System.Text.Encoding.UTF8.GetBytes(csv), "text/csv", $"reviews-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}.csv");
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var review = await _db.Reviews.Where(r => r.Id == id && r.BusinessId == businessId).Include(r => r.Reply).FirstOrDefaultAsync();
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));

        var aiReplies = await _db.AiReplyHistories.Where(a => a.Channel == "google" && a.ReviewId == review.Id)
            .OrderByDescending(a => a.CreatedAt).Take(5).ToListAsync();

        return Ok(ApiResponse<object>.Ok(new
        {
            review.Id,
            review.BusinessId,
            review.GoogleReviewId,
            review.ReviewerName,
            review.ReviewerPhotoUrl,
            review.Rating,
            review.Text,
            review.PublishedAt,
            review.Sentiment,
            review.SentimentScore,
            Keywords = SafeParseJson(review.Keywords),
            review.GoogleReviewUrl,
            review.IsSynced,
            review.IsNew,
            review.CreatedAt,
            review.UpdatedAt,
            review.Reply,
            aiReplies,
        }));
    }

    [HttpPost("sync")]
    public async Task<IActionResult> Sync()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var start = DateTime.UtcNow;
        var syncLog = new SyncLog { Id = IdGen.NewId(), BusinessId = businessId, Status = "IN_PROGRESS", TriggeredBy = "manual" };
        _db.SyncLogs.Add(syncLog);
        await _db.SaveChangesAsync();

        try
        {
            var result = await _google.SyncReviewsAsync(businessId);
            var duration = (DateTime.UtcNow - start).TotalSeconds;

            syncLog.Status = result.TotalSynced > 0 || result.Error == null ? "SUCCESS" : "FAILED";
            syncLog.ReviewsSynced = result.TotalSynced;
            syncLog.NewReviews = result.NewReviews;
            syncLog.UpdatedReviews = result.UpdatedReviews;
            syncLog.CompletedAt = DateTime.UtcNow;
            syncLog.Duration = duration;
            syncLog.Errors = result.Error != null ? System.Text.Json.JsonSerializer.Serialize(new[] { result.Error }) : null;
            await _db.SaveChangesAsync();

            if (result.NewReviews > 0)
            {
                _db.Notifications.Add(new Notification
                {
                    Id = IdGen.NewId(), BusinessId = businessId, Type = "SYNC_COMPLETE",
                    Title = $"Sync complete — {result.NewReviews} new review{(result.NewReviews > 1 ? "s" : "")}",
                    Message = $"Synced {result.TotalSynced} reviews via {(result.Source == "business_profile" ? "Google Business Profile" : "Google Places API")}.",
                });
                await _db.SaveChangesAsync();
            }

            return Ok(ApiResponse<object>.Ok(syncLog,
                result.Error ?? $"Synced {result.TotalSynced} reviews ({result.NewReviews} new) via {(result.Source == "business_profile" ? "Google Business Profile" : "Google Places API")}."));
        }
        catch (Exception err)
        {
            syncLog.Status = "FAILED";
            syncLog.CompletedAt = DateTime.UtcNow;
            syncLog.Duration = (DateTime.UtcNow - start).TotalSeconds;
            syncLog.Errors = System.Text.Json.JsonSerializer.Serialize(new[] { err.Message });
            await _db.SaveChangesAsync();
            throw;
        }
    }

    [HttpPost("{id}/reply")]
    public async Task<IActionResult> Reply(string id, [FromBody] ReplyRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (string.IsNullOrWhiteSpace(body.Text) || body.Text.Length > 4000)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var review = await _db.Reviews.FirstOrDefaultAsync(r => r.Id == id && r.BusinessId == businessId);
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));

        var reply = await _db.ReviewReplies.FirstOrDefaultAsync(r => r.ReviewId == id);
        if (reply == null)
        {
            reply = new ReviewReply { Id = IdGen.NewId(), ReviewId = id, Text = body.Text, IsAiGenerated = body.IsAiGenerated ?? false };
            _db.ReviewReplies.Add(reply);
        }
        else
        {
            reply.Text = body.Text;
            reply.IsAiGenerated = body.IsAiGenerated ?? false;
            reply.UpdatedAt = DateTime.UtcNow;
        }

        var isPlacesReview = review.GoogleReviewId?.StartsWith("places_") ?? false;
        var postedToGoogle = false;
        string? googlePostError = null;

        if (!isPlacesReview && !string.IsNullOrEmpty(review.GoogleReviewId))
        {
            try
            {
                var creds = await _google.GetCredentialsAsync(businessId);
                var accessToken = await _google.GetValidAccessTokenAsync(businessId);
                bool IsPlaceholder(string? v) => string.IsNullOrEmpty(v) || v.Contains("your_") || v.Contains("your-");

                if (accessToken != null && !IsPlaceholder(creds.AccountId) && !IsPlaceholder(creds.LocationId))
                {
                    var reviewName = $"{creds.AccountId}/{creds.LocationId}/reviews/{review.GoogleReviewId}";
                    await _google.PostReplyToGoogleAsync(businessId, reviewName, body.Text);
                    postedToGoogle = true;
                    reply.PostedToGoogle = true;
                    reply.PostedAt = DateTime.UtcNow;
                }
                else
                {
                    googlePostError = "Google Business Profile not configured. Go to Integrations to connect.";
                }
            }
            catch (Exception googleErr)
            {
                googlePostError = googleErr.Message;
            }
        }

        _db.Notifications.Add(new Notification
        {
            Id = IdGen.NewId(),
            BusinessId = businessId,
            Type = "REPLY_POSTED",
            Title = $"Reply to {review.ReviewerName}'s review",
            Message = postedToGoogle
                ? $"Your reply to {review.ReviewerName} has been saved and posted to Google."
                : isPlacesReview
                    ? $"Your reply to {review.ReviewerName} has been saved locally. (Google Places reviews cannot be replied via API — visit Google Maps to reply there.)"
                    : $"Your reply to {review.ReviewerName} has been saved locally.",
            ReviewId = review.Id,
        });

        await _db.SaveChangesAsync();

        return StatusCode(201, ApiResponse<object>.Ok(new
        {
            reply.Id,
            reply.ReviewId,
            reply.Text,
            reply.IsAiGenerated,
            postedToGoogle,
            isPlacesReview,
            reply.CreatedAt,
            reply.UpdatedAt,
        }, postedToGoogle
            ? "Reply posted to Google successfully"
            : isPlacesReview
                ? "Reply saved locally. Note: Google Places reviews must be replied to directly on Google Maps."
                : $"Reply saved locally{(googlePostError != null ? $" (Google posting failed: {googlePostError})" : ".")}"));
    }

    [HttpPut("{id}/reply/{replyId}")]
    public async Task<IActionResult> UpdateReply(string id, string replyId, [FromBody] ReplyRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (string.IsNullOrWhiteSpace(body.Text)) return BadRequest(ApiResponse<object?>.Fail("Reply text required"));

        var existing = await (from rr in _db.ReviewReplies
                               join r in _db.Reviews on rr.ReviewId equals r.Id
                               where rr.Id == replyId && rr.ReviewId == id && r.BusinessId == businessId
                               select rr).FirstOrDefaultAsync();
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("Reply not found"));

        existing.Text = body.Text.Trim();
        existing.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        return Ok(ApiResponse<object>.Ok(existing, "Reply updated"));
    }

    [HttpDelete("{id}/reply/{replyId}")]
    public async Task<IActionResult> DeleteReply(string id, string replyId)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var existing = await (from rr in _db.ReviewReplies
                               join r in _db.Reviews on rr.ReviewId equals r.Id
                               where rr.Id == replyId && rr.ReviewId == id && r.BusinessId == businessId
                               select rr).FirstOrDefaultAsync();
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("Reply not found"));

        _db.ReviewReplies.Remove(existing);
        await _db.SaveChangesAsync();
        return Ok(ApiResponse.Ok("Reply deleted"));
    }

    private static object SafeParseJson(string value)
    {
        try { return System.Text.Json.JsonSerializer.Deserialize<List<string>>(value) ?? new List<string>(); }
        catch { return new List<string>(); }
    }
}
