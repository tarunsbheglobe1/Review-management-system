using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;
using ReviewManagement.Api.Services;

namespace ReviewManagement.Api.Controllers;

public record CreateAdminRequest(string Name, string Email, string Password);
public record UpdateAdminRequest(string? Name, string? Email, bool? IsActive);
public record ResetAdminPasswordRequest(string NewPassword);
public record ChangeMyPasswordRequest(string CurrentPassword, string NewPassword);

[ApiController]
[Route("api/superadmin/admins")]
[Authorize(AuthenticationSchemes = "SuperAdmin")]
public class SuperAdminAdminsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly AuditService _audit;

    public SuperAdminAdminsController(AppDbContext db, AuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    private string SuperAdminId => User.GetUserId()!;

    private Task LogAsync(string action, string? entityId, string description) =>
        _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = SuperAdminId,
            Action = action,
            EntityType = "SuperAdmin",
            EntityId = entityId,
            Description = description,
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString(),
        });

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var admins = await _db.SuperAdmins.OrderBy(a => a.CreatedAt)
            .Select(a => new { a.Id, a.Name, a.Email, a.IsActive, a.LastLogin, a.CreatedAt }).ToListAsync();
        return Ok(ApiResponse<object>.Ok(admins));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateAdminRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.Name) || body.Name.Length < 2 || string.IsNullOrWhiteSpace(body.Email) ||
            string.IsNullOrWhiteSpace(body.Password) || body.Password.Length < 8)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        if (await _db.SuperAdmins.AnyAsync(a => a.Email == body.Email))
            return Conflict(ApiResponse<object?>.Fail("Email already in use"));

        var admin = new SuperAdmin
        {
            Id = IdGen.NewId(), Name = body.Name, Email = body.Email,
            Password = BCrypt.Net.BCrypt.HashPassword(body.Password, 12), IsActive = true,
        };
        _db.SuperAdmins.Add(admin);
        await _db.SaveChangesAsync();

        await LogAsync("CREATE_ADMIN", admin.Id, $"Created Super Admin account: {admin.Email}");

        return StatusCode(201, ApiResponse<object>.Ok(new { admin.Id, admin.Name, admin.Email, admin.IsActive, admin.CreatedAt }));
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateAdminRequest body)
    {
        var target = await _db.SuperAdmins.FirstOrDefaultAsync(a => a.Id == id);
        if (target == null) return NotFound(ApiResponse<object?>.Fail("Admin not found"));

        if (id == SuperAdminId && body.IsActive == false)
            return BadRequest(ApiResponse<object?>.Fail("Cannot deactivate your own account"));

        if (!string.IsNullOrEmpty(body.Name)) target.Name = body.Name;
        if (!string.IsNullOrEmpty(body.Email)) target.Email = body.Email;
        if (body.IsActive.HasValue) target.IsActive = body.IsActive.Value;
        target.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        await LogAsync("UPDATE_ADMIN", target.Id, $"Updated Super Admin account: {target.Email}");

        return Ok(ApiResponse<object>.Ok(new { target.Id, target.Name, target.Email, target.IsActive, target.LastLogin, target.CreatedAt }));
    }

    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(string id, [FromBody] ResetAdminPasswordRequest body)
    {
        if (string.IsNullOrEmpty(body.NewPassword) || body.NewPassword.Length < 8)
            return BadRequest(ApiResponse<object?>.Fail("Password must be at least 8 characters"));

        var target = await _db.SuperAdmins.FirstOrDefaultAsync(a => a.Id == id);
        if (target == null) return NotFound(ApiResponse<object?>.Fail("Admin not found"));

        target.Password = BCrypt.Net.BCrypt.HashPassword(body.NewPassword, 12);
        await _db.SaveChangesAsync();

        await LogAsync("RESET_ADMIN_PASSWORD", target.Id, $"Reset password for Super Admin: {target.Email}");

        return Ok(ApiResponse.Ok("Password reset successfully"));
    }

    [HttpPost("change-my-password")]
    public async Task<IActionResult> ChangeMyPassword([FromBody] ChangeMyPasswordRequest body)
    {
        if (string.IsNullOrEmpty(body.CurrentPassword) || string.IsNullOrEmpty(body.NewPassword) || body.NewPassword.Length < 8)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var admin = await _db.SuperAdmins.FirstOrDefaultAsync(a => a.Id == SuperAdminId);
        if (admin == null) return NotFound(ApiResponse<object?>.Fail("Not found"));

        if (!BCrypt.Net.BCrypt.Verify(body.CurrentPassword, admin.Password))
            return BadRequest(ApiResponse<object?>.Fail("Current password is incorrect"));

        admin.Password = BCrypt.Net.BCrypt.HashPassword(body.NewPassword, 12);
        await _db.SaveChangesAsync();

        await LogAsync("CHANGE_PASSWORD", admin.Id, "Super Admin changed own password");

        return Ok(ApiResponse.Ok("Password changed successfully"));
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        if (id == SuperAdminId) return BadRequest(ApiResponse<object?>.Fail("Cannot delete your own account"));

        var target = await _db.SuperAdmins.FirstOrDefaultAsync(a => a.Id == id);
        if (target == null) return NotFound(ApiResponse<object?>.Fail("Admin not found"));

        _db.SuperAdmins.Remove(target);
        await _db.SaveChangesAsync();

        await LogAsync("DELETE_ADMIN", id, $"Deleted Super Admin account: {target.Email}");

        return Ok(ApiResponse.Ok("Admin account deleted"));
    }
}
