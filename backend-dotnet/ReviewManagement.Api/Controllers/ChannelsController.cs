using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/channels")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class ChannelsController : ControllerBase
{
    private readonly AppDbContext _db;

    public ChannelsController(AppDbContext db)
    {
        _db = db;
    }

    // Real port of channels.ts's isChannelEnabled: Booking.com and
    // TripAdvisor now have real config tables — enabled if the tenant has an
    // active config row for the channel. Expedia/Agoda/Airbnb aren't modeled
    // yet, so they stay honestly disabled. Google is OAuth-connected
    // per-tenant, not Super-Admin-toggled, so it's always shown.
    [HttpGet("status")]
    public async Task<IActionResult> Status()
    {
        var businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));

        var booking = await _db.BookingComHotelConfigs.AnyAsync(c => c.BusinessId == businessId && c.ApiEnabled && c.DeletedAt == null);
        var tripadvisor = await _db.TripAdvisorPropertyConfigs.AnyAsync(c => c.BusinessId == businessId && c.ApiEnabled && c.DeletedAt == null);

        return Ok(ApiResponse<object>.Ok(new
        {
            google = true,
            booking,
            expedia = false,
            agoda = false,
            tripadvisor,
            airbnb = false,
        }));
    }
}
