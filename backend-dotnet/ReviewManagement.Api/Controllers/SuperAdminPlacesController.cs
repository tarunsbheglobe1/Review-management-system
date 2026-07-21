using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Controllers;

[ApiController]
[Route("api/superadmin/places")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminPlacesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;

    public SuperAdminPlacesController(AppDbContext db, IHttpClientFactory httpClientFactory)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
    }

    private async Task<string> GetPlacesApiKeyAsync()
    {
        var row = await _db.GlobalSettings.FirstOrDefaultAsync(g => g.Section == "google");
        if (row == null) return "";
        var data = JsonNode.Parse(row.Data)?.AsObject();
        return data?["apiKey"]?.ToString() ?? "";
    }

    [HttpGet("search")]
    public async Task<IActionResult> Search([FromQuery] string? q)
    {
        var query = (q ?? "").Trim();
        if (string.IsNullOrEmpty(query)) return Ok(ApiResponse<object>.Ok(Array.Empty<object>()));

        var apiKey = await GetPlacesApiKeyAsync();
        if (string.IsNullOrEmpty(apiKey))
            return BadRequest(ApiResponse<object?>.Fail("Google Places API key not configured in SuperAdmin Settings → Google"));

        var client = _httpClientFactory.CreateClient();
        var url = $"https://maps.googleapis.com/maps/api/place/autocomplete/json?input={Uri.EscapeDataString(query)}&types=establishment&key={apiKey}";
        var json = JsonNode.Parse(await client.GetStringAsync(url))!.AsObject();

        var status = json["status"]?.ToString();
        if (status != "OK" && status != "ZERO_RESULTS")
            return BadRequest(ApiResponse<object?>.Fail($"Google API: {status} — {json["error_message"]?.ToString() ?? ""}"));

        var predictions = (json["predictions"]?.AsArray() ?? new JsonArray()).Select(p => new
        {
            placeId = p?["place_id"]?.ToString(),
            description = p?["description"]?.ToString(),
            mainText = p?["structured_formatting"]?["main_text"]?.ToString() ?? p?["description"]?.ToString(),
            secondaryText = p?["structured_formatting"]?["secondary_text"]?.ToString() ?? "",
        });

        return Ok(ApiResponse<object>.Ok(predictions));
    }

    [HttpGet("details/{placeId}")]
    public async Task<IActionResult> Details(string placeId)
    {
        var apiKey = await GetPlacesApiKeyAsync();
        if (string.IsNullOrEmpty(apiKey))
            return BadRequest(ApiResponse<object?>.Fail("Google Places API key not configured in SuperAdmin Settings → Google"));

        var client = _httpClientFactory.CreateClient();
        const string fields = "name,formatted_address,formatted_phone_number,website,address_components,types";
        var url = $"https://maps.googleapis.com/maps/api/place/details/json?place_id={Uri.EscapeDataString(placeId)}&fields={fields}&key={apiKey}";
        var json = JsonNode.Parse(await client.GetStringAsync(url))!.AsObject();

        var status = json["status"]?.ToString();
        if (status != "OK") return BadRequest(ApiResponse<object?>.Fail($"Google API: {status}"));

        var r = json["result"]!.AsObject();
        var comp = new Dictionary<string, string>();
        foreach (var c in r["address_components"]?.AsArray() ?? new JsonArray())
        {
            foreach (var t in c?["types"]?.AsArray() ?? new JsonArray())
                comp[t!.ToString()] = c!["long_name"]?.ToString() ?? "";
        }

        var types = (r["types"]?.AsArray() ?? new JsonArray()).Select(t => t?.ToString() ?? "").ToList();
        var propertyType =
            types.Contains("lodging") || types.Contains("hotel") ? "hotel" :
            types.Contains("restaurant") ? "restaurant" :
            types.Contains("cafe") ? "cafe" :
            types.Contains("spa") ? "spa" : "hotel";

        return Ok(ApiResponse<object>.Ok(new
        {
            placeId,
            name = r["name"]?.ToString() ?? "",
            address = r["formatted_address"]?.ToString() ?? "",
            phone = r["formatted_phone_number"]?.ToString() ?? "",
            website = r["website"]?.ToString() ?? "",
            city = comp.GetValueOrDefault("locality", comp.GetValueOrDefault("administrative_area_level_2", "")),
            state = comp.GetValueOrDefault("administrative_area_level_1", ""),
            country = comp.GetValueOrDefault("country", ""),
            propertyType,
        }));
    }
}
