using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Controllers;

public record CreateBusinessRequest(string Name, string? Slug, string? Industry, string? LogoUrl);
public record UpdateBusinessRequest(string? Name, string? Slug, string? Industry, string? LogoUrl);

[ApiController]
[Route("api/businesses")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class BusinessesController : ControllerBase
{
    private readonly AppDbContext _db;

    public BusinessesController(AppDbContext db)
    {
        _db = db;
    }

    // Phase 1 doesn't model Location/GoogleAuth-as-relation the way Node's
    // include clause does — only the latest active subscription (+ plan) is
    // attached here, since those entities exist in this port.
    private async Task<object> AttachSubscriptionAsync(Business b)
    {
        var sub = await _db.Subscriptions.Where(s => s.BusinessId == b.Id && s.DeletedAt == null)
            .Include(s => s.Plan).OrderByDescending(s => s.CreatedAt).FirstOrDefaultAsync();
        return new
        {
            b.Id, b.Name, b.Slug, b.Industry, b.OwnerId, b.LogoUrl, b.IsActive, b.Plan, b.Status,
            b.Phone, b.Email, b.Website, b.Address, b.Country, b.State, b.City, b.PlaceId,
            b.Timezone, b.Currency, b.Language, b.BrandColor, b.Theme,
            b.TrialEndsAt, b.CreatedAt, b.UpdatedAt,
            subscriptions = sub != null ? new[] { sub } : Array.Empty<Subscription>(),
        };
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var userId = User.GetUserId()!;
        var businesses = await _db.Businesses.Where(b => b.OwnerId == userId && b.DeletedAt == null)
            .OrderByDescending(b => b.CreatedAt).ToListAsync();
        var data = new List<object>();
        foreach (var b in businesses) data.Add(await AttachSubscriptionAsync(b));
        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateBusinessRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.Name) || body.Name.Length > 255)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var userId = User.GetUserId()!;
        var slug = !string.IsNullOrWhiteSpace(body.Slug)
            ? body.Slug
            : System.Text.RegularExpressions.Regex.Replace(body.Name.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');

        if (await _db.Businesses.AnyAsync(b => b.Slug == slug))
            return Conflict(ApiResponse<object?>.Fail("Slug already taken"));

        var freePlan = await _db.Plans.FirstOrDefaultAsync(p => p.Slug == "free");

        var business = new Business
        {
            Id = IdGen.NewId(), Name = body.Name, Slug = slug!, Industry = body.Industry,
            OwnerId = userId, LogoUrl = body.LogoUrl, IsActive = true, Plan = "free",
        };
        _db.Businesses.Add(business);

        if (freePlan != null)
        {
            _db.Subscriptions.Add(new Subscription
            {
                Id = IdGen.NewId(), BusinessId = business.Id, PlanId = freePlan.Id, Status = "active",
                CurrentPeriodStart = DateTime.UtcNow, CurrentPeriodEnd = DateTime.UtcNow.AddDays(30),
            });
        }

        await _db.SaveChangesAsync();
        return StatusCode(201, ApiResponse<object>.Ok(business));
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(string id)
    {
        var userId = User.GetUserId()!;
        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.OwnerId == userId && b.DeletedAt == null);
        if (business == null) return NotFound(ApiResponse<object?>.Fail("Business not found"));
        return Ok(ApiResponse<object>.Ok(await AttachSubscriptionAsync(business)));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateBusinessRequest body)
    {
        var userId = User.GetUserId()!;
        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.OwnerId == userId && b.DeletedAt == null);
        if (business == null) return NotFound(ApiResponse<object?>.Fail("Business not found"));

        if (body.Name != null) business.Name = body.Name;
        if (body.Slug != null) business.Slug = body.Slug;
        if (body.Industry != null) business.Industry = body.Industry;
        if (body.LogoUrl != null) business.LogoUrl = body.LogoUrl;
        business.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(business));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var userId = User.GetUserId()!;
        var business = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == id && b.OwnerId == userId && b.DeletedAt == null);
        if (business == null) return NotFound(ApiResponse<object?>.Fail("Business not found"));

        business.DeletedAt = DateTime.UtcNow;
        business.IsActive = false;
        await _db.SaveChangesAsync();
        return Ok(ApiResponse.Ok("Business deleted"));
    }
}
