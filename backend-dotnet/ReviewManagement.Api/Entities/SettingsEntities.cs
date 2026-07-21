using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("settings")]
public class Settings
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string? BusinessId { get; set; }
    [MaxLength(100)]
    public string Section { get; set; } = "";
    public string Data { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("google_auth")]
public class GoogleAuth
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string? BusinessId { get; set; }
    public string? AccessToken { get; set; }
    public string? RefreshToken { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public bool IsConnected { get; set; } = false;
    [MaxLength(255)] public string? PlaceId { get; set; }
    [MaxLength(255)] public string? AccountId { get; set; }
    [MaxLength(255)] public string? LocationId { get; set; }
    [MaxLength(255)] public string? AccountName { get; set; }
    [MaxLength(255)] public string? LocationName { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
