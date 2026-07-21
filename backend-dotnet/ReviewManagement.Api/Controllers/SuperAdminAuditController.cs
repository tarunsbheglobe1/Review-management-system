using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/superadmin/audit")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminAuditController : ControllerBase
{
    private readonly AppDbContext _db;

    public SuperAdminAuditController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] int page = 1, [FromQuery] int limit = 50,
        [FromQuery] string? type = null, [FromQuery] string? action = null, [FromQuery] string? tenantId = null)
    {
        page = Math.Max(1, page);
        limit = Math.Max(1, limit);

        var saQuery = _db.SuperAdminAuditLogs.AsQueryable();
        if (!string.IsNullOrEmpty(action)) saQuery = saQuery.Where(l => l.Action.Contains(action));
        if (!string.IsNullOrEmpty(type)) saQuery = saQuery.Where(l => l.EntityType == type);
        if (!string.IsNullOrEmpty(tenantId)) saQuery = saQuery.Where(l => l.EntityId == tenantId);

        var tenantQuery = _db.AuditLogs.AsQueryable();
        if (!string.IsNullOrEmpty(action)) tenantQuery = tenantQuery.Where(l => l.Action.Contains(action));
        if (!string.IsNullOrEmpty(type)) tenantQuery = tenantQuery.Where(l => l.EntityType == type);
        if (!string.IsNullOrEmpty(tenantId)) tenantQuery = tenantQuery.Where(l => l.BusinessId == tenantId);

        var saTotal = await saQuery.CountAsync();
        var tenantTotal = await tenantQuery.CountAsync();

        var saLogs = await saQuery.OrderByDescending(l => l.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();
        var tenantLogs = await tenantQuery.OrderByDescending(l => l.CreatedAt).Skip((page - 1) * limit).Take(limit).ToListAsync();

        var saAdminIds = saLogs.Select(l => l.SuperAdminId).Distinct().ToList();
        var admins = await _db.SuperAdmins.Where(a => saAdminIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => new { a.Name, a.Email });

        var saEntries = saLogs.Select(l => (l.CreatedAt, Payload: (object)new
        {
            l.Id, l.SuperAdminId, l.Action, l.EntityType, l.EntityId, l.Description,
            l.OldValues, l.NewValues, l.IpAddress, l.UserAgent, l.CreatedAt,
            source = "superadmin",
            superAdmin = admins.TryGetValue(l.SuperAdminId, out var a) ? a : null,
        }));
        var tenantEntries = tenantLogs.Select(l => (l.CreatedAt, Payload: (object)new
        {
            l.Id, l.UserId, l.BusinessId, l.Action, l.EntityType, l.EntityId, l.OldValues, l.NewValues,
            l.IpAddress, l.UserAgent, l.CreatedAt,
            source = "tenant",
        }));

        var combined = saEntries.Concat(tenantEntries)
            .OrderByDescending(x => x.CreatedAt)
            .Take(limit)
            .Select(x => x.Payload)
            .ToList();

        var total = saTotal + tenantTotal;

        return Ok(ApiResponse<object>.Ok(new { logs = combined, total, page, limit, pages = (int)Math.Ceiling((double)total / limit) }));
    }
}
