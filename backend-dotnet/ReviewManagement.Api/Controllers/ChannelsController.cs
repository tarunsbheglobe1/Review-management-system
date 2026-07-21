using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ReviewManagement.Api.Common;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/channels")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class ChannelsController : ControllerBase
{
    // Phase 1 has no TenantModule/OTA-config tables yet, so every toggleable
    // channel reports disabled — only Google (OAuth-connected per-tenant,
    // not Super-Admin-toggled) is always on, matching Node's behavior.
    [HttpGet("status")]
    public IActionResult Status()
    {
        var businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));

        return Ok(ApiResponse<object>.Ok(new
        {
            google = true,
            booking = false,
            expedia = false,
            agoda = false,
            tripadvisor = false,
            airbnb = false,
        }));
    }
}
