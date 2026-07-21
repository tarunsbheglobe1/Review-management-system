using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class NotificationsController : ControllerBase
{
    private readonly AppDbContext _db;

    public NotificationsController(AppDbContext db)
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

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int page = 1, [FromQuery] int limit = 20, [FromQuery] string? unreadOnly = null)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        page = Math.Max(1, page);
        limit = Math.Min(50, limit <= 0 ? 20 : limit);
        var isUnreadOnly = unreadOnly == "true";

        var query = _db.Notifications.Where(n => n.BusinessId == businessId);
        if (isUnreadOnly) query = query.Where(n => !n.IsRead);

        var total = await query.CountAsync();
        var notifications = await query.OrderByDescending(n => n.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();
        var unreadCount = await _db.Notifications.CountAsync(n => n.BusinessId == businessId && !n.IsRead);

        return Ok(ApiResponse<object>.Ok(new
        {
            notifications,
            total,
            page,
            totalPages = (int)Math.Ceiling((double)total / limit),
            unreadCount,
        }));
    }

    [HttpGet("unread-count")]
    public async Task<IActionResult> UnreadCount()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var count = await _db.Notifications.CountAsync(n => n.BusinessId == businessId && !n.IsRead);
        return Ok(ApiResponse<object>.Ok(new { count }));
    }

    [HttpPut("read-all")]
    public async Task<IActionResult> ReadAll()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var count = await _db.Notifications.Where(n => n.BusinessId == businessId && !n.IsRead)
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.IsRead, true));
        return Ok(ApiResponse.Ok($"{count} notifications marked as read"));
    }

    [HttpPut("{id}/read")]
    public async Task<IActionResult> MarkRead(string id)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var existing = await _db.Notifications.FirstOrDefaultAsync(n => n.Id == id && n.BusinessId == businessId);
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("Notification not found"));

        existing.IsRead = true;
        await _db.SaveChangesAsync();
        return Ok(ApiResponse<object>.Ok(existing, "Notification marked as read"));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var existing = await _db.Notifications.FirstOrDefaultAsync(n => n.Id == id && n.BusinessId == businessId);
        if (existing == null) return NotFound(ApiResponse<object?>.Fail("Notification not found"));

        _db.Notifications.Remove(existing);
        await _db.SaveChangesAsync();
        return Ok(ApiResponse.Ok("Notification deleted"));
    }
}
