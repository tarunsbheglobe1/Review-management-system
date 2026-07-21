using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("users")]
public class User
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(255)]
    public string Email { get; set; } = "";
    [MaxLength(255)]
    public string Name { get; set; } = "";
    [MaxLength(255)]
    public string Password { get; set; } = "";
    [MaxLength(30)]
    public string Role { get; set; } = "ADMIN";
    [MaxLength(500)]
    public string? Avatar { get; set; }
    [MaxLength(50)]
    public string? Phone { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? LastLogin { get; set; }
    [MaxLength(36)]
    public string? BusinessId { get; set; }
    [MaxLength(100)]
    public string Timezone { get; set; } = "UTC";
    [MaxLength(10)]
    public string Language { get; set; } = "en";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
