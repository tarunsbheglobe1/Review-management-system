using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Controllers;

public record CreateTeamRequest(string BusinessId, string Name, string? Description);
public record AddMemberRequest(string UserId, string? Role);
public record UpdateRoleRequest(string Role);

[ApiController]
[Route("api/teams")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class TeamsController : ControllerBase
{
    private static readonly string[] ValidRoles = { "OWNER", "MANAGER", "STAFF", "VIEWER" };

    private readonly AppDbContext _db;

    public TeamsController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? businessId)
    {
        var query = _db.Teams.Where(t => t.DeletedAt == null);
        if (!string.IsNullOrEmpty(businessId)) query = query.Where(t => t.BusinessId == businessId);

        var teams = await query.OrderByDescending(t => t.CreatedAt).ToListAsync();
        var teamIds = teams.Select(t => t.Id).ToList();
        var members = await _db.TeamMembers.Where(m => teamIds.Contains(m.TeamId) && m.DeletedAt == null).ToListAsync();

        var data = teams.Select(t => new
        {
            t.Id,
            t.BusinessId,
            t.Name,
            t.Description,
            t.CreatedAt,
            t.UpdatedAt,
            members = members.Where(m => m.TeamId == t.Id),
        });

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateTeamRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.BusinessId) || string.IsNullOrWhiteSpace(body.Name) || body.Name.Length > 255)
            return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var userId = User.GetUserId()!;
        var biz = await _db.Businesses.FirstOrDefaultAsync(b => b.Id == body.BusinessId && b.OwnerId == userId && b.DeletedAt == null);
        if (biz == null) return StatusCode(403, ApiResponse<object?>.Fail("Access denied"));

        var team = new Team { Id = IdGen.NewId(), BusinessId = body.BusinessId, Name = body.Name, Description = body.Description };
        _db.Teams.Add(team);
        _db.TeamMembers.Add(new TeamMember { Id = IdGen.NewId(), TeamId = team.Id, UserId = userId, Role = "OWNER" });
        await _db.SaveChangesAsync();

        return StatusCode(201, ApiResponse<object>.Ok(team));
    }

    [HttpPost("{id}/members")]
    public async Task<IActionResult> AddMember(string id, [FromBody] AddMemberRequest body)
    {
        if (string.IsNullOrWhiteSpace(body.UserId)) return BadRequest(ApiResponse<object?>.Fail("Validation failed"));
        var role = body.Role ?? "STAFF";
        if (!ValidRoles.Contains(role)) return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var userId = User.GetUserId()!;
        var team = await _db.Teams.FirstOrDefaultAsync(t => t.Id == id && t.DeletedAt == null);
        if (team == null) return NotFound(ApiResponse<object?>.Fail("Team not found"));

        var requesterMember = await _db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == id && m.UserId == userId);
        if (requesterMember == null || !new[] { "OWNER", "MANAGER" }.Contains(requesterMember.Role))
            return StatusCode(403, ApiResponse<object?>.Fail("Insufficient permissions"));

        var targetUser = await _db.Users.FirstOrDefaultAsync(u => u.Id == body.UserId);
        if (targetUser == null) return NotFound(ApiResponse<object?>.Fail("User not found"));

        var member = await _db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == id && m.UserId == body.UserId);
        if (member != null) { member.Role = role; member.DeletedAt = null; member.UpdatedAt = DateTime.UtcNow; }
        else { member = new TeamMember { Id = IdGen.NewId(), TeamId = id, UserId = body.UserId, Role = role }; _db.TeamMembers.Add(member); }
        await _db.SaveChangesAsync();

        return StatusCode(201, ApiResponse<object>.Ok(member));
    }

    [HttpDelete("{id}/members/{userId}")]
    public async Task<IActionResult> RemoveMember(string id, string userId)
    {
        var requesterId = User.GetUserId()!;
        var team = await _db.Teams.FirstOrDefaultAsync(t => t.Id == id && t.DeletedAt == null);
        if (team == null) return NotFound(ApiResponse<object?>.Fail("Team not found"));

        var requesterMember = await _db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == id && m.UserId == requesterId);
        var isSelf = userId == requesterId;
        if (!isSelf && (requesterMember == null || !new[] { "OWNER", "MANAGER" }.Contains(requesterMember.Role)))
            return StatusCode(403, ApiResponse<object?>.Fail("Insufficient permissions"));

        await _db.TeamMembers.Where(m => m.TeamId == id && m.UserId == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.DeletedAt, DateTime.UtcNow));

        return Ok(ApiResponse.Ok("Member removed"));
    }

    [HttpPut("{id}/members/{userId}")]
    public async Task<IActionResult> UpdateRole(string id, string userId, [FromBody] UpdateRoleRequest body)
    {
        if (!ValidRoles.Contains(body.Role)) return BadRequest(ApiResponse<object?>.Fail("Validation failed"));

        var requesterId = User.GetUserId()!;
        var team = await _db.Teams.FirstOrDefaultAsync(t => t.Id == id && t.DeletedAt == null);
        if (team == null) return NotFound(ApiResponse<object?>.Fail("Team not found"));

        var requesterMember = await _db.TeamMembers.FirstOrDefaultAsync(m => m.TeamId == id && m.UserId == requesterId);
        if (requesterMember == null || !new[] { "OWNER", "MANAGER" }.Contains(requesterMember.Role))
            return StatusCode(403, ApiResponse<object?>.Fail("Insufficient permissions"));

        var count = await _db.TeamMembers.Where(m => m.TeamId == id && m.UserId == userId && m.DeletedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, body.Role));

        return Ok(ApiResponse<object>.Ok(new { count }));
    }
}
