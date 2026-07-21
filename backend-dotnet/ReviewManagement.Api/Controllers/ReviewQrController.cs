using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;
using QrModel = ReviewManagement.Api.Models.ReviewQrCode;

namespace ReviewManagement.Api.Controllers;

public record CreateReviewQrRequest(string Label, string? Channel, string Url);
public record UpdateReviewQrRequest(string? Label, string? Channel, string? Url);

[ApiController]
[Route("api/review-qr")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class ReviewQrController : ControllerBase
{
    private static readonly string[] ValidChannels = { "google", "booking", "expedia", "agoda", "tripadvisor", "custom" };

    private readonly AppDbContext _db;
    private readonly SettingsBlobService _blobs;

    public ReviewQrController(AppDbContext db, SettingsBlobService blobs)
    {
        _db = db;
        _blobs = blobs;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    private static string GoogleWriteReviewUrl(string placeId) => $"https://search.google.com/local/writereview?placeid={placeId}";

    // Ensures at most one auto-generated, non-deletable entry per channel,
    // sourced from Business.PlaceId — Phase 2 adds the TripAdvisor
    // (TripAdvisorPropertyConfig.reviewUrl) auto-sync once that table exists.
    private async Task<List<QrModel>> EnsureAutoQrAsync(string businessId, List<QrModel> codes, string channel, string label, string? url)
    {
        var existing = codes.FirstOrDefault(c => c.Auto && c.Channel == channel);
        if (string.IsNullOrEmpty(url)) return codes;

        if (existing == null)
        {
            var now = DateTime.UtcNow.ToString("o");
            var entry = new QrModel { Id = IdGen.NewId(), Label = label, Channel = channel, Url = url, Auto = true, CreatedAt = now, UpdatedAt = now };
            codes.Add(entry);
            await _blobs.SaveListAsync(businessId, "review_qr_codes", codes);
        }
        else if (existing.Url != url)
        {
            existing.Url = url;
            existing.UpdatedAt = DateTime.UtcNow.ToString("o");
            await _blobs.SaveListAsync(businessId, "review_qr_codes", codes);
        }
        return codes;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var codes = await _blobs.GetListAsync<QrModel>(businessId, "review_qr_codes");
        var placeId = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.PlaceId).FirstOrDefaultAsync();
        codes = await EnsureAutoQrAsync(businessId, codes, "google", "Google Review",
            !string.IsNullOrEmpty(placeId) ? GoogleWriteReviewUrl(placeId) : null);

        return Ok(ApiResponse<object>.Ok(codes));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateReviewQrRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var channel = body.Channel ?? "custom";
        if (string.IsNullOrWhiteSpace(body.Label) || body.Label.Length > 100 || !ValidChannels.Contains(channel) ||
            string.IsNullOrWhiteSpace(body.Url) || !Uri.TryCreate(body.Url, UriKind.Absolute, out _))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var codes = await _blobs.GetListAsync<QrModel>(businessId, "review_qr_codes");
        var now = DateTime.UtcNow.ToString("o");
        var entry = new QrModel { Id = IdGen.NewId(), Label = body.Label.Trim(), Channel = channel, Url = body.Url.Trim(), Auto = false, CreatedAt = now, UpdatedAt = now };
        codes.Add(entry);
        await _blobs.SaveListAsync(businessId, "review_qr_codes", codes);

        return StatusCode(201, ApiResponse<object>.Ok(entry));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateReviewQrRequest body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (body.Channel != null && !ValidChannels.Contains(body.Channel))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));
        if (body.Url != null && !Uri.TryCreate(body.Url, UriKind.Absolute, out _))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var codes = await _blobs.GetListAsync<QrModel>(businessId, "review_qr_codes");
        var existing = codes.FirstOrDefault(c => c.Id == id);
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("Not found"));
        if (existing.Auto)
            return BadRequest(ApiResponse<object?>.Fail("This QR code is generated automatically from your property setup and can't be edited."));

        if (body.Label != null) existing.Label = body.Label.Trim();
        if (body.Channel != null) existing.Channel = body.Channel;
        if (body.Url != null) existing.Url = body.Url.Trim();
        existing.UpdatedAt = DateTime.UtcNow.ToString("o");
        await _blobs.SaveListAsync(businessId, "review_qr_codes", codes);

        return Ok(ApiResponse<object>.Ok(existing));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var codes = await _blobs.GetListAsync<QrModel>(businessId, "review_qr_codes");
        var target = codes.FirstOrDefault(c => c.Id == id);
        if (target == null) return NotFound(ApiResponse<object?>.Fail("Not found"));
        if (target.Auto)
            return BadRequest(ApiResponse<object?>.Fail("This QR code is generated automatically from your property setup and can't be deleted — it stays in sync automatically."));

        codes.Remove(target);
        await _blobs.SaveListAsync(businessId, "review_qr_codes", codes);

        return Ok(ApiResponse.Ok("Deleted"));
    }
}
