using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;
using System.Text.Json.Nodes;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/superadmin/settings")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminSettingsController : ControllerBase
{
    private static readonly string[] Sections =
        { "general", "security", "google", "bookingcom", "expedia", "agoda", "tripadvisor", "ai", "branding", "billing", "maintenance" };

    private static readonly string[] SecretKeys =
        { "clientSecret", "apiKey", "gatewayKey", "apiSecret", "apiSecretEncrypted", "password", "credentialsEncrypted", "clientSecretEncrypted", "stripePk", "stripeWebhookSecret", "apiKeyEncrypted", "token", "tokenEncrypted" };

    private static readonly Dictionary<string, JsonObject> Defaults = new()
    {
        ["general"] = new JsonObject
        {
            ["platformName"] = "eGlobe Reviews", ["platformUrl"] = "http://localhost", ["defaultTheme"] = "dark",
            ["systemVersion"] = "2.0.0", ["defaultTimezone"] = "Asia/Kolkata", ["defaultCurrency"] = "INR",
            ["defaultLanguage"] = "en", ["supportEmail"] = "", ["supportPhone"] = "",
        },
        ["security"] = new JsonObject
        {
            ["maxLoginAttempts"] = 5, ["lockoutMinutes"] = 30, ["sessionTimeoutHours"] = 24,
            ["requireMfa"] = false, ["ipWhitelistEnabled"] = false,
        },
        ["google"] = new JsonObject { ["clientId"] = "", ["clientSecret"] = "", ["callbackUrl"] = "", ["apiKey"] = "" },
        ["bookingcom"] = new JsonObject
        {
            ["username"] = "", ["password"] = "", ["credentialsEncrypted"] = "",
            ["clientId"] = "", ["clientSecret"] = "", ["clientSecretEncrypted"] = "",
        },
        ["expedia"] = new JsonObject { ["apiKey"] = "", ["apiSecret"] = "", ["apiSecretEncrypted"] = "" },
        ["agoda"] = new JsonObject
        {
            ["authMode"] = "apikey", ["apiKey"] = "", ["apiKeyEncrypted"] = "", ["token"] = "",
            ["tokenEncrypted"] = "", ["siteId"] = "", ["baseUrl"] = "", ["languageId"] = "1",
        },
        ["tripadvisor"] = new JsonObject { ["apiKey"] = "", ["apiKeyEncrypted"] = "", ["language"] = "en" },
        ["ai"] = new JsonObject
        {
            ["provider"] = "openai", ["model"] = "gpt-4o-mini", ["apiKey"] = "",
            ["maxTokens"] = 500, ["temperature"] = 0.7, ["globalRateLimit"] = 100,
        },
        ["branding"] = new JsonObject { ["logoUrl"] = "", ["primaryColor"] = "#7C3AED", ["faviconUrl"] = "", ["appName"] = "eGlobe Reviews" },
        ["billing"] = new JsonObject { ["currency"] = "USD", ["taxRate"] = 18, ["trialDays"] = 14, ["gatewayKey"] = "" },
        ["maintenance"] = new JsonObject { ["enabled"] = false, ["message"] = "System maintenance in progress. Back shortly.", ["allowedIps"] = "" },
    };

    private readonly AppDbContext _db;
    private readonly AuditService _audit;
    private readonly EncryptionService _encryption;

    public SuperAdminSettingsController(AppDbContext db, AuditService audit, EncryptionService encryption)
    {
        _db = db;
        _audit = audit;
        _encryption = encryption;
    }

    private static JsonObject DefaultsCopy(string section) => JsonNode.Parse(Defaults[section].ToJsonString())!.AsObject();
    private static void Merge(JsonObject target, JsonObject source) { foreach (var kv in source.ToList()) target[kv.Key] = kv.Value?.DeepClone(); }

    private static JsonObject Mask(string section, JsonObject data)
    {
        var masked = JsonNode.Parse(data.ToJsonString())!.AsObject();
        if (section == "bookingcom" && masked["username"] != null)
            masked["username"] = EncryptionService.MaskUsername(masked["username"]!.ToString());
        if (section != "google")
        {
            foreach (var k in SecretKeys)
            {
                if (masked.ContainsKey(k) && !string.IsNullOrEmpty(masked[k]?.ToString()))
                    masked[k] = "***masked***";
            }
        }
        return masked;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var rows = await _db.GlobalSettings.ToListAsync();
        var result = new JsonObject();
        foreach (var section in Sections)
        {
            var row = rows.FirstOrDefault(r => r.Section == section);
            var data = DefaultsCopy(section);
            if (row != null) Merge(data, JsonNode.Parse(row.Data)!.AsObject());
            result[section] = Mask(section, data);
        }
        return Ok(ApiResponse<object>.Ok(new { settings = result }));
    }

    [HttpGet("{section}")]
    public async Task<IActionResult> GetSection(string section)
    {
        if (!Sections.Contains(section)) return BadRequest(ApiResponse<object?>.Fail("Invalid section"));

        var row = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == section);
        var data = DefaultsCopy(section);
        if (row != null) Merge(data, JsonNode.Parse(row.Data)!.AsObject());

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpPut("{section}")]
    public async Task<IActionResult> UpdateSection(string section, [FromBody] JsonObject? body)
    {
        if (!Sections.Contains(section)) return BadRequest(ApiResponse<object?>.Fail("Invalid section"));

        var existing = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == section);
        var existingData = existing != null ? JsonNode.Parse(existing.Data)!.AsObject() : new JsonObject();

        var incoming = body ?? new JsonObject();
        var sanitised = new JsonObject();
        foreach (var kv in incoming)
        {
            var s = kv.Value?.ToString() ?? "";
            if (!s.Contains("***")) sanitised[kv.Key] = kv.Value?.DeepClone();
        }

        if (section == "bookingcom")
        {
            var username = sanitised["username"]?.ToString() ?? existingData["username"]?.ToString() ?? "";
            var password = sanitised["password"]?.ToString();
            if (!string.IsNullOrEmpty(username) && !string.IsNullOrEmpty(password))
                sanitised["credentialsEncrypted"] = _encryption.EncryptCredentials(username, password);
            sanitised.Remove("password");

            var clientSecret = sanitised["clientSecret"]?.ToString();
            if (!string.IsNullOrEmpty(clientSecret)) sanitised["clientSecretEncrypted"] = _encryption.Encrypt(clientSecret);
            sanitised.Remove("clientSecret");
        }

        if (section == "expedia")
        {
            var apiSecret = sanitised["apiSecret"]?.ToString();
            if (!string.IsNullOrEmpty(apiSecret)) sanitised["apiSecretEncrypted"] = _encryption.Encrypt(apiSecret);
            sanitised.Remove("apiSecret");
        }

        if (section == "agoda")
        {
            var apiKey = sanitised["apiKey"]?.ToString();
            if (!string.IsNullOrEmpty(apiKey)) sanitised["apiKeyEncrypted"] = _encryption.Encrypt(apiKey);
            sanitised.Remove("apiKey");

            var token = sanitised["token"]?.ToString();
            if (!string.IsNullOrEmpty(token)) sanitised["tokenEncrypted"] = _encryption.Encrypt(token);
            sanitised.Remove("token");
        }

        if (section == "tripadvisor")
        {
            var apiKey = sanitised["apiKey"]?.ToString();
            if (!string.IsNullOrEmpty(apiKey)) sanitised["apiKeyEncrypted"] = _encryption.Encrypt(apiKey);
            sanitised.Remove("apiKey");
        }

        var merged = DefaultsCopy(section);
        Merge(merged, existingData);
        Merge(merged, sanitised);

        if (existing != null) { existing.Data = merged.ToJsonString(); existing.UpdatedById = User.GetUserId(); existing.UpdatedAt = DateTime.UtcNow; }
        else _db.GlobalSettings.Add(new GlobalSetting { Id = IdGen.NewId(), Section = section, Data = merged.ToJsonString(), UpdatedById = User.GetUserId() });
        await _db.SaveChangesAsync();

        await _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = User.GetUserId(),
            Action = "UPDATE_GLOBAL_SETTING",
            EntityType = "GlobalSetting",
            Description = $"Updated global setting: {section}",
            NewValues = sanitised,
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString(),
        });

        return Ok(ApiResponse<object>.Ok(Mask(section, merged), $"{section} settings saved"));
    }
}
