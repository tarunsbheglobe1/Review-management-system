using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;

namespace ReviewManagement.Api.Controllers;

public record ChangePasswordRequest(string CurrentPassword, string NewPassword);

[ApiController]
[Route("api/superadmin/auth")]
public class SuperAdminAuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly JwtService _jwt;
    private readonly AuditService _audit;
    private readonly ILogger<SuperAdminAuthController> _logger;

    public SuperAdminAuthController(AppDbContext db, JwtService jwt, AuditService audit, ILogger<SuperAdminAuthController> logger)
    {
        _db = db;
        _jwt = jwt;
        _audit = audit;
        _logger = logger;
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.Email) || string.IsNullOrWhiteSpace(body.Password))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var admin = await _db.SuperAdmins.FirstOrDefaultAsync(a => a.Email == body.Email);
        if (admin == null || !admin.IsActive)
        {
            _logger.LogWarning("SA login failed for {Email}", body.Email);
            return Unauthorized(ApiResponse<object?>.Fail("Incorrect email or password. Please try again."));
        }
        if (!BCrypt.Net.BCrypt.Verify(body.Password, admin.Password))
        {
            _logger.LogWarning("SA login bad password for {Email}", body.Email);
            return Unauthorized(ApiResponse<object?>.Fail("Incorrect email or password. Please try again."));
        }

        admin.LastLogin = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var token = _jwt.SignSuperAdminToken(new SuperAdminTokenPayload(admin.Id, admin.Email, admin.Name));

        await _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = admin.Id,
            Action = "LOGIN",
            EntityType = "SuperAdmin",
            EntityId = admin.Id,
            Description = "Super Admin login",
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
            UserAgent = Request.Headers.UserAgent.ToString(),
        });

        return Ok(ApiResponse<object>.Ok(new
        {
            token,
            admin = new { id = admin.Id, email = admin.Email, name = admin.Name, lastLogin = admin.LastLogin },
        }));
    }

    [HttpGet("me")]
    [Authorize(AuthenticationSchemes = "SuperAdmin")]
    public async Task<IActionResult> Me()
    {
        var id = User.GetUserId();
        var admin = await _db.SuperAdmins.Where(a => a.Id == id)
            .Select(a => new { a.Id, a.Email, a.Name, a.IsActive, a.LastLogin, a.CreatedAt, a.TwoFactorEnabled })
            .FirstOrDefaultAsync();
        if (admin == null) return NotFound(ApiResponse<object?>.Fail("Not found"));
        return Ok(ApiResponse<object>.Ok(admin));
    }

    [HttpPost("logout")]
    [Authorize(AuthenticationSchemes = "SuperAdmin")]
    public async Task<IActionResult> Logout()
    {
        await _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = User.GetUserId(),
            Action = "LOGOUT",
            EntityType = "SuperAdmin",
            EntityId = User.GetUserId(),
            Description = "Super Admin logout",
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
        });
        return Ok(ApiResponse.Ok("Logged out"));
    }

    [HttpPost("change-password")]
    [Authorize(AuthenticationSchemes = "SuperAdmin")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.CurrentPassword) || (body.NewPassword?.Length ?? 0) < 8)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var admin = await _db.SuperAdmins.FirstOrDefaultAsync(a => a.Id == User.GetUserId());
        if (admin == null) return NotFound(ApiResponse<object?>.Fail("Not found"));

        if (!BCrypt.Net.BCrypt.Verify(body.CurrentPassword, admin.Password))
            return BadRequest(ApiResponse<object?>.Fail("Current password incorrect"));

        admin.Password = BCrypt.Net.BCrypt.HashPassword(body.NewPassword, 12);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(new AuditLogOptions
        {
            SuperAdminId = admin.Id,
            Action = "CHANGE_PASSWORD",
            EntityType = "SuperAdmin",
            Description = "Password changed",
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
        });

        return Ok(ApiResponse.Ok("Password updated"));
    }
}
