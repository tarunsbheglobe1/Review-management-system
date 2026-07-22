using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services.TripAdvisor;

namespace ReviewManagement.Api.Controllers;

public record TripAdvisorReplyRequest(string Text);
public record TripAdvisorSyncRequest(string? HotelId);

[ApiController]
[Route("api/tripadvisor")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class TripAdvisorController : ControllerBase
{
    private static readonly string[] ViewRoles = { "OWNER", "MANAGER", "RECEPTION", "ADMIN" };
    private static readonly string[] ReplyRoles = { "OWNER", "MANAGER", "ADMIN" };

    private readonly AppDbContext _db;
    private readonly TripAdvisorService _service;

    public TripAdvisorController(AppDbContext db, TripAdvisorService service)
    {
        _db = db;
        _service = service;
    }

    private string BusinessId => User.GetBusinessId() ?? "";
    private string? Role => User.GetRole();

    // Gated per-tenant: only accessible once a Super Admin has enabled a
    // TripAdvisor property config for this business (isChannelEnabled).
    private async Task<IActionResult?> RequireChannelEnabledAsync()
    {
        if (string.IsNullOrEmpty(BusinessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));

        var enabled = await _db.TripAdvisorPropertyConfigs.AnyAsync(c => c.BusinessId == BusinessId && c.ApiEnabled && c.DeletedAt == null);
        if (!enabled)
            return StatusCode(403, new { success = false, error = "This channel isn't enabled for your account — contact your Super Admin.", channelDisabled = true });

        return null;
    }

    private IActionResult? RequireRole(string[] roles)
    {
        if (Role == null || !roles.Contains(Role)) return StatusCode(403, ApiResponse<object?>.Fail("Insufficient permissions"));
        return null;
    }

    [HttpGet("reviews")]
    public async Task<IActionResult> ListReviews(
        [FromQuery] string? hotelId, [FromQuery] string? rating, [FromQuery] string? replyStatus, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        var guard = await RequireChannelEnabledAsync(); if (guard != null) return guard;
        var role = RequireRole(ViewRoles); if (role != null) return role;

        page = Math.Max(1, page);
        limit = Math.Min(100, Math.Max(1, limit));

        var query = _db.TripAdvisorReviews.Where(r => r.BusinessId == BusinessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(r => r.HotelId == hotelId);
        if (!string.IsNullOrEmpty(rating) && rating != "all" && int.TryParse(rating, out var ratingNum)) query = query.Where(r => r.Rating == ratingNum);
        if (replyStatus == "replied") query = query.Where(r => r.IsReplied);
        if (replyStatus == "unreplied") query = query.Where(r => !r.IsReplied);
        if (!string.IsNullOrEmpty(search))
            query = query.Where(r => r.GuestName.Contains(search) || (r.Title != null && r.Title.Contains(search)) || r.ReviewText.Contains(search));

        var total = await query.CountAsync();
        var reviews = await query.OrderByDescending(r => r.SubmittedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        return Ok(ApiResponse<object>.Ok(new { reviews, total, page, limit, totalPages = (int)Math.Ceiling((double)total / limit) }));
    }

    [HttpGet("reviews/{id}")]
    public async Task<IActionResult> GetReview(string id)
    {
        var guard = await RequireChannelEnabledAsync(); if (guard != null) return guard;
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var review = await _db.TripAdvisorReviews.FirstOrDefaultAsync(r => r.Id == id && r.BusinessId == BusinessId);
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));
        return Ok(ApiResponse<object>.Ok(review));
    }

    [HttpPost("reviews/{id}/reply")]
    public async Task<IActionResult> ReplyToReview(string id, [FromBody] TripAdvisorReplyRequest body)
    {
        var guard = await RequireChannelEnabledAsync(); if (guard != null) return guard;
        var role = RequireRole(ReplyRoles); if (role != null) return role;

        if (string.IsNullOrWhiteSpace(body.Text) || body.Text.Trim().Length > 4000)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var review = await _db.TripAdvisorReviews.FirstOrDefaultAsync(r => r.Id == id && r.BusinessId == BusinessId);
        if (review == null) return NotFound(ApiResponse<object?>.Fail("Review not found"));
        if (review.IsReplied) return Conflict(ApiResponse<object?>.Fail("A reply has already been recorded for this review."));
        if (!review.IsEligibleForResponse) return UnprocessableEntity(ApiResponse<object?>.Fail("This review is not eligible for a response."));

        var result = await _service.PostReplyAsync(BusinessId, id, body.Text);

        return StatusCode(result.Posted ? 201 : 502, new
        {
            success = result.Posted,
            message = result.Posted ? result.Message : $"TripAdvisor reply failed: {result.Message}",
        });
    }

    [HttpPost("sync")]
    public async Task<IActionResult> TriggerSync([FromBody] TripAdvisorSyncRequest? body)
    {
        var guard = await RequireChannelEnabledAsync(); if (guard != null) return guard;
        var role = RequireRole(ReplyRoles); if (role != null) return role;

        List<string> hotelIds;
        if (!string.IsNullOrEmpty(body?.HotelId)) hotelIds = new List<string> { body.HotelId };
        else hotelIds = await _db.TripAdvisorPropertyConfigs.Where(c => c.BusinessId == BusinessId && c.ApiEnabled && c.DeletedAt == null).Select(c => c.HotelId).ToListAsync();

        if (hotelIds.Count == 0)
            return BadRequest(ApiResponse<object?>.Fail("No TripAdvisor-configured properties found for this tenant."));

        // No queue infra in this deployment — run synchronously (Node queues
        // this on BullMQ/Redis).
        var results = new List<TripAdvisorSyncResult>();
        foreach (var hotelId in hotelIds)
            results.Add(await _service.SyncPropertyAsync(BusinessId, hotelId, "manual"));

        return Ok(ApiResponse<object>.Ok(new { hotelIds, results }));
    }

    [HttpGet("sync-logs")]
    public async Task<IActionResult> GetSyncLogs([FromQuery] string? hotelId)
    {
        var guard = await RequireChannelEnabledAsync(); if (guard != null) return guard;
        var role = RequireRole(ViewRoles); if (role != null) return role;

        var query = _db.TripAdvisorSyncLogs.Where(s => s.BusinessId == BusinessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(s => s.HotelId == hotelId);
        var logs = await query.OrderByDescending(s => s.StartedAt).Take(100).ToListAsync();

        return Ok(ApiResponse<object>.Ok(logs));
    }
}
