using System.Security.Claims;

namespace ReviewManagement.Api.Common;

public static class ClaimsPrincipalExtensions
{
    public static string? GetUserId(this ClaimsPrincipal user) => user.FindFirst("id")?.Value;
    public static string? GetBusinessId(this ClaimsPrincipal user) => user.FindFirst("businessId")?.Value;
    public static string? GetRole(this ClaimsPrincipal user) => user.FindFirst("role")?.Value;
    public static string? GetName(this ClaimsPrincipal user) => user.FindFirst("name")?.Value;
    public static string? GetEmail(this ClaimsPrincipal user) => user.FindFirst("email")?.Value;
}
