using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services.BookingCom;

public class HotelAccessException : Exception
{
    public HotelAccessException(string message = "You do not have access to this property.") : base(message) { }
}

public record HotelScope(bool Unrestricted, List<string> HotelIds);

// OWNER always sees every property in their tenant. Every other role
// (ADMIN/MANAGER/RECEPTION/etc.) is restricted to properties explicitly
// granted via UserPropertyAccess — empty by default, i.e. "no access" until
// an OWNER assigns properties on the settings screen.
public class BookingAccessControlService
{
    private readonly AppDbContext _db;

    public BookingAccessControlService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<HotelScope> ResolveHotelScopeAsync(string userId, string businessId, string? role)
    {
        if (role == "OWNER") return new HotelScope(true, new List<string>());
        var hotelIds = await GetAssignedHotelIdsAsync(userId, businessId);
        return new HotelScope(false, hotelIds);
    }

    public async Task AssertHotelAccessibleAsync(string userId, string businessId, string? role, string hotelId)
    {
        var scope = await ResolveHotelScopeAsync(userId, businessId, role);
        if (scope.Unrestricted) return;
        if (!scope.HotelIds.Contains(hotelId)) throw new HotelAccessException();
    }

    public async Task<List<string>> GetAssignedHotelIdsAsync(string userId, string businessId)
    {
        return await _db.UserPropertyAccesses
            .Where(a => a.UserId == userId && a.BusinessId == businessId)
            .Select(a => a.HotelId)
            .ToListAsync();
    }

    public async Task<List<string>> SetAssignedHotelsAsync(string userId, string businessId, List<string> hotelIds)
    {
        var unique = hotelIds.Where(h => !string.IsNullOrEmpty(h)).Distinct().ToList();

        var existing = _db.UserPropertyAccesses.Where(a => a.UserId == userId && a.BusinessId == businessId);
        _db.UserPropertyAccesses.RemoveRange(existing);
        await _db.SaveChangesAsync();

        if (unique.Count > 0)
        {
            foreach (var hotelId in unique)
                _db.UserPropertyAccesses.Add(new UserPropertyAccess { Id = Common.IdGen.NewId(), UserId = userId, BusinessId = businessId, HotelId = hotelId });
            await _db.SaveChangesAsync();
        }

        return unique;
    }

    // For the "Property Access" settings screen: every active tenant user
    // (excluding OWNER, who is always unrestricted) with their assigned hotelIds.
    public async Task<List<object>> ListAssignmentsForBusinessAsync(string businessId)
    {
        var users = await _db.Users
            .Where(u => u.BusinessId == businessId && u.IsActive && u.Role != "OWNER")
            .OrderBy(u => u.Name)
            .Select(u => new { u.Id, u.Name, u.Email, u.Role })
            .ToListAsync();

        var accessRows = await _db.UserPropertyAccesses
            .Where(a => a.BusinessId == businessId)
            .Select(a => new { a.UserId, a.HotelId })
            .ToListAsync();

        var byUser = accessRows.GroupBy(a => a.UserId).ToDictionary(g => g.Key, g => g.Select(a => a.HotelId).ToList());

        return users.Select(u => (object)new
        {
            u.Id,
            u.Name,
            u.Email,
            u.Role,
            assignedHotelIds = byUser.TryGetValue(u.Id, out var ids) ? ids : new List<string>(),
        }).ToList();
    }
}
