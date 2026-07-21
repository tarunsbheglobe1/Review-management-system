using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;

namespace ReviewManagement.Api.Controllers;

public record LoginRequest(string Email, string Password);

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly JwtService _jwt;
    private readonly ILogger<AuthController> _logger;

    public AuthController(AppDbContext db, JwtService jwt, ILogger<AuthController> logger)
    {
        _db = db;
        _jwt = jwt;
        _logger = logger;
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.Email) || string.IsNullOrWhiteSpace(body.Password))
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email == body.Email);
        if (user == null || !user.IsActive)
        {
            _logger.LogWarning("Failed login attempt for {Email}", body.Email);
            return Unauthorized(ApiResponse<object?>.Fail("Invalid credentials", "Email or password is incorrect"));
        }

        if (!BCrypt.Net.BCrypt.Verify(body.Password, user.Password))
        {
            _logger.LogWarning("Failed login attempt (bad password) for {Email}", body.Email);
            return Unauthorized(ApiResponse<object?>.Fail("Invalid credentials", "Email or password is incorrect"));
        }

        user.LastLogin = DateTime.UtcNow;

        var business = await _db.Businesses
            .Where(b => b.DeletedAt == null && b.OwnerId == user.Id)
            .Select(b => new { b.Id, b.Status })
            .FirstOrDefaultAsync();
        // Node also matches tenantUsers membership; Phase 1 keeps ownership-only
        // since TeamMember/tenantUsers membership isn't wired to business lookup here.
        business ??= (user.BusinessId != null
            ? await _db.Businesses.Where(b => b.Id == user.BusinessId && b.DeletedAt == null)
                .Select(b => new { b.Id, b.Status }).FirstOrDefaultAsync()
            : null);

        await _db.SaveChangesAsync();

        if (business?.Status == "suspended")
            return StatusCode(403, ApiResponse<object?>.Fail("Account suspended", "Your account has been suspended. Contact support."));

        var token = _jwt.SignUserToken(new UserTokenPayload(user.Id, user.Email, user.Name, user.Role, business?.Id));

        return Ok(ApiResponse<object>.Ok(new
        {
            token,
            user = new
            {
                id = user.Id,
                email = user.Email,
                name = user.Name,
                role = user.Role,
                avatar = user.Avatar,
                lastLogin = user.LastLogin,
                businessId = business?.Id,
            },
        }, "Login successful"));
    }

    [HttpGet("me")]
    [Authorize(AuthenticationSchemes = "Tenant")]
    public async Task<IActionResult> Me()
    {
        var id = User.GetUserId();
        var user = await _db.Users.Where(u => u.Id == id)
            .Select(u => new { u.Id, u.Email, u.Name, u.Role, u.Avatar, u.LastLogin, u.CreatedAt })
            .FirstOrDefaultAsync();
        if (user == null) return NotFound(ApiResponse<object?>.Fail("User not found"));
        return Ok(ApiResponse<object>.Ok(new { user }));
    }

    [HttpPost("logout")]
    public IActionResult Logout() => Ok(ApiResponse.Ok("Logged out successfully"));

    [HttpPost("refresh")]
    [Authorize(AuthenticationSchemes = "Tenant")]
    public async Task<IActionResult> Refresh()
    {
        var id = User.GetUserId();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null || !user.IsActive) return Unauthorized(ApiResponse<object?>.Fail("User inactive"));
        var token = _jwt.SignUserToken(new UserTokenPayload(user.Id, user.Email, user.Name, user.Role, User.GetBusinessId()));
        return Ok(ApiResponse<object>.Ok(new { token }));
    }
}
