using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;
using PropertyModel = ReviewManagement.Api.Models.Property;

namespace ReviewManagement.Api.Controllers;

// View-only for tenants — properties are added/edited/removed by the Super
// Admin console (Phase 2); tenant admins can only view and switch the active one.
[ApiController]
[Route("api/properties")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class PropertiesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly SettingsBlobService _blobs;

    public PropertiesController(AppDbContext db, SettingsBlobService blobs)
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

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var props = await _blobs.GetListAsync<PropertyModel>(businessId, "properties");
        string? activeId = await _blobs.GetActivePropertyIdAsync(businessId);
        if (activeId != null && !props.Any(p => p.Id == activeId)) activeId = null;
        if (activeId == null && props.Count > 0) activeId = props[0].Id;

        var businessName = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.Name).FirstOrDefaultAsync();

        return Ok(ApiResponse<object>.Ok(new { properties = props, activeId, businessName = (object?)businessName ?? null }));
    }

    [HttpPost("{id}/activate")]
    public async Task<IActionResult> Activate(string id)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var props = await _blobs.GetListAsync<PropertyModel>(businessId, "properties");
        var prop = props.FirstOrDefault(p => p.Id == id);
        if (prop == null) return NotFound(ApiResponse<object?>.Fail("Property not found"));

        await _blobs.SetActivePropertyIdAsync(businessId, prop.Id);
        return Ok(ApiResponse<object>.Ok(new { activeId = prop.Id }));
    }
}
