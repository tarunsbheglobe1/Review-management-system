using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using System.Text.Json;

namespace ReviewManagement.Api.Services;

// Generic read/write helper for the "JSON blob in the Settings table" storage
// pattern used by PropertyService.ts and ReviewQrService.ts — same table,
// keyed by (businessId, section), no dedicated EF entity needed per blob type.
public class SettingsBlobService
{
    private readonly AppDbContext _db;

    public SettingsBlobService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<List<T>> GetListAsync<T>(string businessId, string section)
    {
        var row = await _db.Settings.FirstOrDefaultAsync(s => s.BusinessId == businessId && s.Section == section);
        if (row == null) return new List<T>();
        return JsonSerializer.Deserialize<List<T>>(row.Data) ?? new List<T>();
    }

    public async Task SaveListAsync<T>(string businessId, string section, List<T> items)
    {
        var existing = await _db.Settings.FirstOrDefaultAsync(s => s.BusinessId == businessId && s.Section == section);
        var json = JsonSerializer.Serialize(items);
        if (existing != null) { existing.Data = json; existing.UpdatedAt = DateTime.UtcNow; }
        else _db.Settings.Add(new Entities.Settings { Id = IdGen.NewId(), BusinessId = businessId, Section = section, Data = json });
        await _db.SaveChangesAsync();
    }

    public async Task<string?> GetActivePropertyIdAsync(string businessId)
    {
        var row = await _db.Settings.FirstOrDefaultAsync(s => s.BusinessId == businessId && s.Section == "active_property");
        if (row == null) return null;
        var parsed = JsonSerializer.Deserialize<Dictionary<string, string>>(row.Data);
        return parsed != null && parsed.TryGetValue("id", out var id) ? id : null;
    }

    public async Task SetActivePropertyIdAsync(string businessId, string id)
    {
        var existing = await _db.Settings.FirstOrDefaultAsync(s => s.BusinessId == businessId && s.Section == "active_property");
        var json = JsonSerializer.Serialize(new { id });
        if (existing != null) { existing.Data = json; existing.UpdatedAt = DateTime.UtcNow; }
        else _db.Settings.Add(new Entities.Settings { Id = IdGen.NewId(), BusinessId = businessId, Section = "active_property", Data = json });
        await _db.SaveChangesAsync();
    }
}
