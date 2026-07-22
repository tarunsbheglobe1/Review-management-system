using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace ReviewManagement.Api.Services;

public record UserTokenPayload(string Id, string Email, string Name, string Role, string? BusinessId);
public record SuperAdminTokenPayload(string Id, string Email, string Name);

public class JwtService
{
    private readonly string _userSecret;
    private readonly string _superAdminSecret;
    private readonly string _userExpiresIn;

    public JwtService(IConfiguration config)
    {
        _userSecret = config["Jwt:Secret"]
            ?? throw new InvalidOperationException("Jwt:Secret is not configured");
        _superAdminSecret = config["Jwt:SuperAdminSecret"]
            ?? throw new InvalidOperationException("Jwt:SuperAdminSecret is not configured");
        _userExpiresIn = config["Jwt:ExpiresIn"] ?? "7d";
    }

    public string SignUserToken(UserTokenPayload payload)
    {
        var claims = new List<Claim>
        {
            new("id", payload.Id),
            new("email", payload.Email),
            new("name", payload.Name),
            new("role", payload.Role),
        };
        if (payload.BusinessId != null) claims.Add(new Claim("businessId", payload.BusinessId));

        return WriteToken(claims, _userSecret, ParseExpiry(_userExpiresIn));
    }

    public string SignSuperAdminToken(SuperAdminTokenPayload payload)
    {
        var claims = new List<Claim>
        {
            new("id", payload.Id),
            new("email", payload.Email),
            new("name", payload.Name),
            new("isSuperAdmin", "true"),
        };
        return WriteToken(claims, _superAdminSecret, TimeSpan.FromHours(12));
    }

    private static string WriteToken(List<Claim> claims, string secret, TimeSpan expiresIn)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            claims: claims,
            expires: DateTime.UtcNow.Add(expiresIn),
            signingCredentials: creds);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static TimeSpan ParseExpiry(string value)
    {
        if (value.EndsWith("d") && int.TryParse(value[..^1], out var days)) return TimeSpan.FromDays(days);
        if (value.EndsWith("h") && int.TryParse(value[..^1], out var hours)) return TimeSpan.FromHours(hours);
        return TimeSpan.FromDays(7);
    }

    public SecurityKey UserSigningKey => new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_userSecret));
    public SecurityKey SuperAdminSigningKey => new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_superAdminSecret));

    // Google's OAuth redirect (public, no Authorization header we control) needs
    // a way to know which tenant kicked off the flow — a short-lived signed
    // state token carrying businessId, same secret as tenant JWTs.
    public string SignOAuthState(string businessId) =>
        WriteToken(new List<Claim> { new("businessId", businessId) }, _userSecret, TimeSpan.FromMinutes(15));

    public string? VerifyOAuthState(string? state)
    {
        if (string.IsNullOrEmpty(state)) return null;
        try
        {
            var handler = new JwtSecurityTokenHandler();
            var principal = handler.ValidateToken(state, new TokenValidationParameters
            {
                ValidateIssuer = false,
                ValidateAudience = false,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = UserSigningKey,
            }, out _);
            return principal.FindFirst("businessId")?.Value;
        }
        catch
        {
            return null;
        }
    }
}
