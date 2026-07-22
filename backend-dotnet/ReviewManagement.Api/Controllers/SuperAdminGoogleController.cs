using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

// Google connection status for every tenant — read-only visibility. Google
// is OAuth-connected per-tenant (GoogleAuth, one row per business) by that
// tenant's own Owner/Admin, not a multi-property adapter like the other OTA
// channels, so there is no create/enable/disable action here.
[ApiController]
[Route("api/superadmin/google")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminGoogleController : ControllerBase
{
    private readonly AppDbContext _db;

    public SuperAdminGoogleController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetConnections()
    {
        var businesses = await _db.Businesses
            .Where(b => b.DeletedAt == null)
            .Select(b => new { b.Id, b.Name, b.PlaceId })
            .ToListAsync();

        var businessIds = businesses.Select(b => b.Id).ToList();
        var auths = await _db.GoogleAuths
            .Where(a => a.BusinessId != null && businessIds.Contains(a.BusinessId))
            .ToListAsync();

        // Not unique on BusinessId — in practice a business has at most one;
        // take the most recently updated if there's ever more than one.
        var authByBusiness = auths
            .GroupBy(a => a.BusinessId!)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(a => a.UpdatedAt).First());

        var data = businesses.Select(b =>
        {
            var auth = authByBusiness.GetValueOrDefault(b.Id);
            return new
            {
                businessId = b.Id,
                businessName = b.Name,
                placeId = b.PlaceId,
                isConnected = auth?.IsConnected ?? false,
                accountName = auth?.AccountName,
                locationName = auth?.LocationName,
                updatedAt = auth?.UpdatedAt,
            };
        });

        return Ok(ApiResponse<object>.Ok(data));
    }
}
