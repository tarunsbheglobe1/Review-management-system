using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("businesses")]
public class Business
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(255)]
    public string Name { get; set; } = "";
    [MaxLength(255)]
    public string Slug { get; set; } = "";
    [MaxLength(100)]
    public string? Industry { get; set; }
    [MaxLength(36)]
    public string OwnerId { get; set; } = "";
    [MaxLength(500)]
    public string? LogoUrl { get; set; }
    public bool IsActive { get; set; } = true;
    [MaxLength(50)]
    public string Plan { get; set; } = "trial";
    [MaxLength(30)]
    public string Status { get; set; } = "trial";

    [MaxLength(50)] public string? Phone { get; set; }
    [MaxLength(255)] public string? Email { get; set; }
    [MaxLength(500)] public string? Website { get; set; }
    [MaxLength(500)] public string? Address { get; set; }
    [MaxLength(100)] public string? Country { get; set; }
    [MaxLength(100)] public string? State { get; set; }
    [MaxLength(100)] public string? City { get; set; }
    [MaxLength(50)] public string? GstNumber { get; set; }
    [MaxLength(255)] public string? PlaceId { get; set; }
    [MaxLength(100)] public string Timezone { get; set; } = "UTC";
    [MaxLength(10)] public string Currency { get; set; } = "USD";
    [MaxLength(10)] public string Language { get; set; } = "en";
    [MaxLength(20)] public string BrandColor { get; set; } = "#6366f1";
    [MaxLength(20)] public string Theme { get; set; } = "light";

    public DateTime? TrialEndsAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public DateTime? GracePeriodEnd { get; set; }
    public DateTime? SuspendedAt { get; set; }
    [MaxLength(500)] public string? SuspendReason { get; set; }

    public int MaxHotels { get; set; } = 1;
    public int MaxUsers { get; set; } = 5;
    public int MaxRooms { get; set; } = 50;
    public int MaxBookings { get; set; } = 1000;
    public int StorageLimit { get; set; } = 1024;
    public int ApiCallsLimit { get; set; } = 10000;
    public int SmsCredits { get; set; } = 0;
    public int EmailLimit { get; set; } = 1000;
    public int WhatsappCredits { get; set; } = 0;
    public int MaxAiTokens { get; set; } = 100000;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
}

[Table("tenant_modules")]
public class TenantModule
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string BusinessId { get; set; } = "";
    [MaxLength(100)]
    public string Module { get; set; } = "";
    public bool IsEnabled { get; set; } = true;
    public string? Config { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("teams")]
public class Team
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string BusinessId { get; set; } = "";
    [MaxLength(255)]
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
}

[Table("team_members")]
public class TeamMember
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string TeamId { get; set; } = "";
    [MaxLength(36)]
    public string UserId { get; set; } = "";
    [MaxLength(20)]
    public string Role { get; set; } = "STAFF";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
}

[Table("plans")]
public class Plan
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(100)]
    public string Name { get; set; } = "";
    [MaxLength(100)]
    public string Slug { get; set; } = "";
    public double Price { get; set; } = 0;
    [MaxLength(20)]
    public string Interval { get; set; } = "month";
    public string Features { get; set; } = "[]";
    public int ReviewLimit { get; set; } = 50;
    public int LocationLimit { get; set; } = 1;
    public int UserLimit { get; set; } = 1;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
}

[Table("subscriptions")]
public class Subscription
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string BusinessId { get; set; } = "";
    [MaxLength(36)]
    public string PlanId { get; set; } = "";
    [MaxLength(30)]
    public string Status { get; set; } = "trial";
    public DateTime? TrialEndsAt { get; set; }
    public DateTime? CurrentPeriodStart { get; set; }
    public DateTime? CurrentPeriodEnd { get; set; }
    [MaxLength(255)] public string? StripeCustomerId { get; set; }
    [MaxLength(255)] public string? StripeSubscriptionId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }

    public Plan? Plan { get; set; }
}

[Table("audit_logs")]
public class AuditLog
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string? UserId { get; set; }
    [MaxLength(36)] public string? BusinessId { get; set; }
    [MaxLength(100)] public string Action { get; set; } = "";
    [MaxLength(100)] public string EntityType { get; set; } = "";
    [MaxLength(36)] public string? EntityId { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    [MaxLength(45)] public string? IpAddress { get; set; }
    [MaxLength(500)] public string? UserAgent { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
