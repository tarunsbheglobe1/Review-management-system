using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Controllers;

// Public, no auth — platform-wide white-label settings set by the Super Admin.
[ApiController]
[Route("api/branding")]
public class BrandingController : ControllerBase
{
    private readonly AppDbContext _db;

    public BrandingController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> Get()
    {
        var defaults = new JsonObject
        {
            ["appName"] = "eGlobe Reviews",
            ["logoUrl"] = "",
            ["faviconUrl"] = "",
            ["primaryColor"] = "#7C3AED",
        };

        var row = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "branding");
        if (row != null)
        {
            var parsed = JsonNode.Parse(row.Data)?.AsObject();
            if (parsed != null)
                foreach (var kv in parsed) defaults[kv.Key] = kv.Value?.DeepClone();
        }

        return Ok(ApiResponse<object>.Ok(defaults));
    }
}
