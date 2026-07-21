using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;

namespace ReviewManagement.Api.Controllers;

public record GenerateReplyRequest(string? ReviewId, string Channel, string ReviewText, double Rating, string ReviewerName, string Tone, string? BusinessName, string? Instructions);
public record MarkUsedRequest(string AiReplyId);
public record AnalyzeSentimentRequest(string Text);
public record ImproveReplyRequest(string Text, string? Tone);

[ApiController]
[Route("api/ai")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class AiController : ControllerBase
{
    private static readonly string[] ValidChannels = { "google", "booking", "expedia", "agoda", "tripadvisor" };
    private static readonly string[] ValidTones = { "professional", "friendly", "formal", "luxury", "hospitality", "empathetic" };
    private static readonly string[] PositiveWords = { "great", "excellent", "amazing", "wonderful", "fantastic", "love", "perfect", "best", "outstanding", "exceptional", "beautiful", "superb" };
    private static readonly string[] NegativeWords = { "bad", "terrible", "awful", "horrible", "worst", "poor", "disappointed", "dirty", "noisy", "slow", "rude", "disgusting", "unacceptable" };

    private readonly AppDbContext _db;

    public AiController(AppDbContext db)
    {
        _db = db;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    // Phase 1 only models the Google review table — other channels' own review
    // tables (Booking.com/Expedia/Agoda/TripAdvisor) don't exist yet, so a
    // reviewId under any of those channels can never be verified as owned.
    private async Task<bool> ReviewBelongsToTenantAsync(string channel, string reviewId, string businessId)
    {
        if (channel != "google") return false;
        return await _db.Reviews.AnyAsync(r => r.Id == reviewId && r.BusinessId == businessId);
    }

    [HttpPost("generate-reply")]
    public async Task<IActionResult> GenerateReply([FromBody] GenerateReplyRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var channel = string.IsNullOrEmpty(body.Channel) ? "google" : body.Channel;
        if (!ValidChannels.Contains(channel) || string.IsNullOrWhiteSpace(body.ReviewText) ||
            body.Rating < 1 || body.Rating > 5 || string.IsNullOrWhiteSpace(body.ReviewerName) ||
            !ValidTones.Contains(body.Tone))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var start = DateTime.UtcNow;
        var profileName = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.Name).FirstOrDefaultAsync() ?? "our business";
        var businessName = !string.IsNullOrWhiteSpace(body.BusinessName) ? body.BusinessName : profileName;

        var result = AiTemplateService.GenerateReply(body.Tone, (int)Math.Round(body.Rating), businessName);
        var processingTime = (DateTime.UtcNow - start).TotalSeconds;

        if (!string.IsNullOrEmpty(body.ReviewId) && await ReviewBelongsToTenantAsync(channel, body.ReviewId, businessId))
        {
            _db.AiReplyHistories.Add(new AiReplyHistory
            {
                Id = IdGen.NewId(),
                BusinessId = businessId,
                ReviewId = body.ReviewId,
                Channel = channel,
                GeneratedReply = result.Reply,
                Tone = body.Tone,
                Model = result.Model,
                ProcessingTime = processingTime,
                WasUsed = false,
            });
            await _db.SaveChangesAsync();
        }

        return Ok(ApiResponse<object>.Ok(new
        {
            reply = result.Reply,
            tone = body.Tone,
            confidence = 0.92,
            processingTime,
            source = result.Source,
            tokensUsed = (int?)null,
        }));
    }

    [HttpPost("mark-used")]
    public async Task<IActionResult> MarkUsed([FromBody] MarkUsedRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (string.IsNullOrEmpty(body.AiReplyId)) return BadRequest(ApiResponse<object?>.Fail("aiReplyId required"));

        var existing = await _db.AiReplyHistories.FirstOrDefaultAsync(a => a.Id == body.AiReplyId && a.BusinessId == businessId);
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("AI reply not found"));

        existing.WasUsed = true;
        await _db.SaveChangesAsync();
        return Ok(ApiResponse.Ok("Reply marked as used"));
    }

    [HttpPost("analyze-sentiment")]
    public IActionResult AnalyzeSentiment([FromBody] AnalyzeSentimentRequest body)
    {
        if (string.IsNullOrEmpty(body.Text)) return BadRequest(ApiResponse<object?>.Fail("Text required"));

        var lower = body.Text.ToLowerInvariant();
        var pos = PositiveWords.Count(w => lower.Contains(w));
        var neg = NegativeWords.Count(w => lower.Contains(w));

        var sentiment = "NEUTRAL";
        var score = 0.5;
        if (pos > neg) { sentiment = "POSITIVE"; score = Math.Min(0.95, 0.5 + pos * 0.1); }
        else if (neg > pos) { sentiment = "NEGATIVE"; score = Math.Max(0.05, 0.5 - neg * 0.1); }

        return Ok(ApiResponse<object>.Ok(new { sentiment, score, positiveSignals = pos, negativeSignals = neg }));
    }

    [HttpPost("improve-reply")]
    public IActionResult ImproveReply([FromBody] ImproveReplyRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (string.IsNullOrEmpty(body.Text)) return BadRequest(ApiResponse<object?>.Fail("Text required"));

        var tone = body.Tone ?? "professional";
        var result = AiTemplateService.GenerateReply(tone, 3, "our business");
        return Ok(ApiResponse<object>.Ok(new { improvedText = result.Reply, tone, source = result.Source }));
    }

    [HttpGet("config")]
    public IActionResult Config()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        // Phase 1: no OpenAI/NVIDIA NIM key is wired up — always the
        // template-only fallback, matching the Node app's actual current
        // behavior with a placeholder OPENAI_API_KEY.
        return Ok(ApiResponse<object>.Ok(new { provider = "template", model = "template", autoReply = false, hasApiKey = false }));
    }
}
