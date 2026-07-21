using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

// Phase 1: Google is the only channel with its own review table, so the
// unified pending-AI-reply queue (UnifiedAiReplyQueue.ts) only has a google
// branch here — Phase 2 adds the booking/expedia/agoda/tripadvisor/airbnb
// joins once those tables exist.
[ApiController]
[Route("api/automation")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class AutomationController : ControllerBase
{
    private readonly AppDbContext _db;

    public AutomationController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet("pending-ai-replies")]
    public async Task<IActionResult> PendingAiReplies()
    {
        var businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));

        var historyRows = await _db.AiReplyHistories
            .Where(h => h.BusinessId == businessId && !h.WasUsed && h.Channel == "google")
            .OrderByDescending(h => h.CreatedAt)
            .ToListAsync();

        var latest = historyRows.GroupBy(h => h.ReviewId).Select(g => g.First()).ToList();
        var reviewIds = latest.Select(h => h.ReviewId).ToList();
        var reviews = await _db.Reviews
            .Where(r => reviewIds.Contains(r.Id) && r.BusinessId == businessId && r.Reply == null)
            .ToListAsync();
        var reviewsById = reviews.ToDictionary(r => r.Id);

        var joined = latest
            .Where(h => reviewsById.ContainsKey(h.ReviewId))
            .Select(h => (history: h, review: reviewsById[h.ReviewId]))
            .OrderByDescending(x => x.review.PublishedAt);

        var result = joined.Select(x => new
        {
            id = x.review.Id,
            channel = "google",
            reviewerName = x.review.ReviewerName,
            rating = x.review.Rating,
            text = x.review.Text,
            sentiment = x.review.Sentiment == "POSITIVE" || x.review.Sentiment == "NEGATIVE" ? x.review.Sentiment : "NEUTRAL",
            publishedAt = x.review.PublishedAt,
            aiReply = new
            {
                id = x.history.Id,
                generatedReply = x.history.GeneratedReply,
                tone = x.history.Tone,
                model = x.history.Model,
                createdAt = x.history.CreatedAt,
                wasUsed = x.history.WasUsed,
            },
        });

        return Ok(ApiResponse<object>.Ok(result));
    }
}
