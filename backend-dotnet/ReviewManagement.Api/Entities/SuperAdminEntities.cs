using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("super_admins")]
public class SuperAdmin
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(255)]
    public string Email { get; set; } = "";
    [MaxLength(255)]
    public string Name { get; set; } = "";
    [MaxLength(255)]
    public string Password { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public DateTime? LastLogin { get; set; }
    public bool TwoFactorEnabled { get; set; } = false;
    public string? TwoFactorSecret { get; set; }
    public string? IpWhitelist { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("global_settings")]
public class GlobalSetting
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(100)]
    public string Section { get; set; } = "";
    public string Data { get; set; } = "";
    [MaxLength(36)]
    public string? UpdatedById { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("super_admin_audit_logs")]
public class SuperAdminAuditLog
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string SuperAdminId { get; set; } = "";
    [MaxLength(100)]
    public string Action { get; set; } = "";
    [MaxLength(100)]
    public string EntityType { get; set; } = "";
    [MaxLength(36)]
    public string? EntityId { get; set; }
    [MaxLength(500)]
    public string? Description { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    [MaxLength(50)]
    public string? IpAddress { get; set; }
    [MaxLength(500)]
    public string? UserAgent { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
