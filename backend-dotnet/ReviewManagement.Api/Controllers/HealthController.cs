using Microsoft.AspNetCore.Mvc;
using ReviewManagement.Api.Common;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/health")]
public class HealthController : ControllerBase
{
    [HttpGet]
    public IActionResult Get() => Ok(ApiResponse<object>.Ok(new { status = "ok", timestamp = DateTime.UtcNow }));
}
