using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/settings")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class SettingsController : ControllerBase
{
    private static readonly string[] ValidSections = { "google", "openai", "business", "notifications" };
    private static readonly string[] SuperAdminOnlySections = { "google", "business" };
    private static readonly string[] BusinessBackedFields = { "name", "address", "city", "state", "country", "phone", "email", "website" };

    private static readonly Dictionary<string, JsonObject> SectionDefaults = new()
    {
        ["google"] = new JsonObject { ["apiKey"] = "", ["placeId"] = "", ["accountId"] = "", ["locationId"] = "", ["isConnected"] = false, ["lastSync"] = null },
        ["openai"] = new JsonObject { ["apiKey"] = "", ["model"] = "gpt-4o", ["temperature"] = 0.7, ["maxTokens"] = 500, ["defaultTone"] = "professional", ["autoSuggest"] = true },
        ["business"] = new JsonObject { ["name"] = "", ["address"] = "", ["phone"] = "", ["email"] = "", ["website"] = "", ["industry"] = "hotel", ["description"] = "" },
        ["notifications"] = new JsonObject { ["newReviewAlert"] = true, ["negativeReviewAlert"] = true, ["slackWebhook"] = "" },
    };

    private readonly AppDbContext _db;
    private readonly AuditService _audit;

    public SettingsController(AppDbContext db, AuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    private static JsonObject DefaultsCopy(string section) => JsonNode.Parse(SectionDefaults[section].ToJsonString())!.AsObject();

    private static JsonObject MaskSecrets(string section, JsonObject data)
    {
        var d = JsonNode.Parse(data.ToJsonString())!.AsObject();
        if (section == "openai" && d["apiKey"] != null && !string.IsNullOrEmpty(d["apiKey"]!.ToString()))
            d["apiKey"] = "sk-***masked***";
        return d;
    }

    private static void Merge(JsonObject target, JsonObject source)
    {
        foreach (var kv in source.ToList())
            target[kv.Key] = kv.Value?.DeepClone();
    }

    private async Task<JsonObject> GetPlatformGoogleApiKeyAsync()
    {
        var row = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "google");
        var apiKey = "";
        if (row != null)
        {
            var parsed = JsonNode.Parse(row.Data)?.AsObject();
            apiKey = parsed?["apiKey"]?.ToString() ?? "";
        }
        return new JsonObject { ["apiKey"] = apiKey };
    }

    private async Task<JsonObject> GetTenantPlaceIdAsync(string businessId)
    {
        var biz = await _db.Businesses.Where(b => b.Id == businessId).Select(b => b.PlaceId).FirstOrDefaultAsync();
        return new JsonObject { ["placeId"] = biz ?? "" };
    }

    private async Task<JsonObject> GetTenantGoogleOAuthFieldsAsync(string businessId)
    {
        var auth = await _db.GoogleAuths.FirstOrDefaultAsync(a => a.BusinessId == businessId);
        return new JsonObject { ["accountId"] = auth?.AccountId ?? "", ["locationId"] = auth?.LocationId ?? "" };
    }

    private async Task SaveTenantGoogleOAuthFieldsAsync(string businessId, string? accountId, string? locationId)
    {
        var existing = await _db.GoogleAuths.FirstOrDefaultAsync(a => a.BusinessId == businessId);
        if (existing != null)
        {
            if (accountId != null) existing.AccountId = accountId;
            if (locationId != null) existing.LocationId = locationId;
        }
        else
        {
            _db.GoogleAuths.Add(new GoogleAuth { Id = IdGen.NewId(), BusinessId = businessId, AccountId = accountId, LocationId = locationId });
        }
        await _db.SaveChangesAsync();
    }

    private async Task<Dictionary<string, string>> GetBusinessBackedFieldsAsync(string businessId)
    {
        var biz = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId);
        if (biz == null) return new();
        return new Dictionary<string, string>
        {
            ["name"] = biz.Name ?? "",
            ["address"] = biz.Address ?? "",
            ["city"] = biz.City ?? "",
            ["state"] = biz.State ?? "",
            ["country"] = biz.Country ?? "",
            ["phone"] = biz.Phone ?? "",
            ["email"] = biz.Email ?? "",
            ["website"] = biz.Website ?? "",
        };
    }

    private async Task<Settings?> FindSettingAsync(string businessId, string section) =>
        await _db.Settings.FirstOrDefaultAsync(s => s.BusinessId == businessId && s.Section == section);

    private async Task UpsertSettingAsync(string businessId, string section, string data)
    {
        var existing = await FindSettingAsync(businessId, section);
        if (existing != null) { existing.Data = data; existing.UpdatedAt = DateTime.UtcNow; }
        else _db.Settings.Add(new Settings { Id = IdGen.NewId(), BusinessId = businessId, Section = section, Data = data });
        await _db.SaveChangesAsync();
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var rows = await _db.Settings.Where(s => s.BusinessId == businessId).ToListAsync();
        var result = new JsonObject();
        foreach (var section in ValidSections)
        {
            var row = rows.FirstOrDefault(r => r.Section == section);
            var data = DefaultsCopy(section);
            if (row != null) Merge(data, JsonNode.Parse(row.Data)!.AsObject());
            result[section] = MaskSecrets(section, data);
        }

        var google = result["google"]!.AsObject();
        Merge(google, await GetPlatformGoogleApiKeyAsync());
        Merge(google, await GetTenantPlaceIdAsync(businessId));
        Merge(google, await GetTenantGoogleOAuthFieldsAsync(businessId));

        var business = result["business"]!.AsObject();
        foreach (var kv in await GetBusinessBackedFieldsAsync(businessId)) business[kv.Key] = kv.Value;

        return Ok(ApiResponse<object>.Ok(result));
    }

    [HttpGet("{section}")]
    public async Task<IActionResult> GetSection(string section)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (!ValidSections.Contains(section)) return BadRequest(ApiResponse<object?>.Fail("Invalid section"));

        var row = await FindSettingAsync(businessId, section);
        var data = DefaultsCopy(section);
        if (row != null) Merge(data, JsonNode.Parse(row.Data)!.AsObject());

        if (section == "google")
        {
            Merge(data, await GetPlatformGoogleApiKeyAsync());
            Merge(data, await GetTenantPlaceIdAsync(businessId));
            Merge(data, await GetTenantGoogleOAuthFieldsAsync(businessId));
        }
        if (section == "business")
            foreach (var kv in await GetBusinessBackedFieldsAsync(businessId)) data[kv.Key] = kv.Value;

        return Ok(ApiResponse<object>.Ok(MaskSecrets(section, data)));
    }

    [HttpPut("{section}")]
    public async Task<IActionResult> UpdateSection(string section, [FromBody] JsonObject? body)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (!ValidSections.Contains(section)) return BadRequest(ApiResponse<object?>.Fail("Invalid section"));
        if (SuperAdminOnlySections.Contains(section))
        {
            var label = section == "google" ? "Google API Configuration" : "Operator Profile";
            return StatusCode(403, ApiResponse<object?>.Fail($"{label} is managed by your Super Admin — contact them to make changes."));
        }

        var existing = await FindSettingAsync(businessId, section);
        var existingData = existing != null ? JsonNode.Parse(existing.Data)!.AsObject() : new JsonObject();

        var incoming = body ?? new JsonObject();
        var sanitised = new JsonObject();
        foreach (var kv in incoming)
        {
            var s = kv.Value?.ToString() ?? "";
            if (!s.Contains("***") && s != "") sanitised[kv.Key] = kv.Value?.DeepClone();
        }

        (string? accountId, string? locationId)? oauthFieldChanges = null;
        if (section == "google")
        {
            sanitised.Remove("apiKey");
            sanitised.Remove("placeId");
            if (sanitised.ContainsKey("accountId") || sanitised.ContainsKey("locationId"))
            {
                var accountId = sanitised.ContainsKey("accountId") ? sanitised["accountId"]!.ToString() : null;
                var locationId = sanitised.ContainsKey("locationId") ? sanitised["locationId"]!.ToString() : null;
                oauthFieldChanges = (accountId, locationId);
                sanitised.Remove("accountId");
                sanitised.Remove("locationId");
            }
        }

        Dictionary<string, string> businessBacked = new();
        if (section == "business")
        {
            var before = await GetBusinessBackedFieldsAsync(businessId);
            var changes = new Dictionary<string, string>();
            foreach (var f in BusinessBackedFields)
            {
                if (sanitised.ContainsKey(f))
                {
                    var val = sanitised[f]!.ToString();
                    if (val != (before.TryGetValue(f, out var b) ? b : ""))
                        changes[f] = val;
                    sanitised.Remove(f);
                }
            }
            if (changes.Count > 0)
            {
                var biz = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId);
                if (biz != null)
                {
                    foreach (var kv in changes)
                    {
                        switch (kv.Key)
                        {
                            case "name": biz.Name = kv.Value; break;
                            case "address": biz.Address = kv.Value; break;
                            case "city": biz.City = kv.Value; break;
                            case "state": biz.State = kv.Value; break;
                            case "country": biz.Country = kv.Value; break;
                            case "phone": biz.Phone = kv.Value; break;
                            case "email": biz.Email = kv.Value; break;
                            case "website": biz.Website = kv.Value; break;
                        }
                    }
                    biz.UpdatedAt = DateTime.UtcNow;
                    await _db.SaveChangesAsync();
                }

                await _audit.LogAsync(new AuditLogOptions
                {
                    UserId = User.GetUserId(),
                    BusinessId = businessId,
                    Action = "UPDATE_BUSINESS_PROFILE",
                    EntityType = "Business",
                    EntityId = businessId,
                    Description = $"Operator profile updated by {User.GetName() ?? User.GetEmail() ?? "tenant admin"}",
                    OldValues = changes.Keys.ToDictionary(f => f, f => (object?)(before.TryGetValue(f, out var b) ? b : "")),
                    NewValues = changes.ToDictionary(kv => kv.Key, kv => (object?)kv.Value),
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
                    UserAgent = Request.Headers.UserAgent.ToString(),
                });
            }
            businessBacked = new Dictionary<string, string>(before);
            foreach (var kv in changes) businessBacked[kv.Key] = kv.Value;
        }

        var merged = DefaultsCopy(section);
        Merge(merged, existingData);
        Merge(merged, sanitised);
        await UpsertSettingAsync(businessId, section, merged.ToJsonString());
        if (oauthFieldChanges.HasValue) await SaveTenantGoogleOAuthFieldsAsync(businessId, oauthFieldChanges.Value.accountId, oauthFieldChanges.Value.locationId);

        JsonObject responseData;
        if (section == "google")
        {
            responseData = DefaultsCopy(section);
            Merge(responseData, merged);
            Merge(responseData, await GetPlatformGoogleApiKeyAsync());
            Merge(responseData, await GetTenantPlaceIdAsync(businessId));
            Merge(responseData, await GetTenantGoogleOAuthFieldsAsync(businessId));
        }
        else if (section == "business")
        {
            responseData = DefaultsCopy(section);
            Merge(responseData, merged);
            foreach (var kv in businessBacked) responseData[kv.Key] = kv.Value;
        }
        else
        {
            responseData = merged;
        }

        return Ok(ApiResponse<object>.Ok(MaskSecrets(section, responseData), $"{section} settings saved"));
    }

    [HttpPost("test/{type}")]
    public async Task<IActionResult> Test(string type)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;

        var row = await FindSettingAsync(businessId, type);
        var data = row != null ? JsonNode.Parse(row.Data)!.AsObject() : new JsonObject();
        if (type == "google")
        {
            Merge(data, await GetPlatformGoogleApiKeyAsync());
            Merge(data, await GetTenantPlaceIdAsync(businessId));
        }
        await Task.Delay(400);

        var apiKey = data["apiKey"]?.ToString() ?? "";
        var hasKey = !string.IsNullOrEmpty(apiKey);

        object? result = type switch
        {
            "google" => new { success = hasKey, message = hasKey ? "Google API key configured" : "Google API key not set — ask your Super Admin to configure it" },
            "openai" => new { success = hasKey, message = hasKey ? "OpenAI API key configured" : "OpenAI API key not set" },
            _ => null,
        };
        if (result == null) return BadRequest(ApiResponse<object?>.Fail("Invalid test type"));

        return Ok(ApiResponse<object>.Ok(result));
    }
}
