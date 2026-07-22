using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("tripadvisor_property_configs")]
public class TripAdvisorPropertyConfig
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(100)] public string PropertyId { get; set; } = "";
    [MaxLength(255)] public string? PropertyName { get; set; }
    [MaxLength(1000)] public string? ReviewUrl { get; set; }
    [MaxLength(20)] public string Environment { get; set; } = "production";
    public bool ApiEnabled { get; set; } = false;
    public bool AutoSyncEnabled { get; set; } = true;
    public int SyncIntervalMinutes { get; set; } = 60;
    public DateTime? LastSyncAt { get; set; }
    public DateTime? LastSuccessfulSyncAt { get; set; }
    public string? LastError { get; set; }
    [MaxLength(20)] public string? HealthStatus { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
}

[Table("tripadvisor_reviews")]
public class TripAdvisorReview
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(100)] public string PropertyId { get; set; } = "";
    [MaxLength(255)] public string ReviewId { get; set; } = "";
    [MaxLength(255)] public string GuestName { get; set; } = "";
    [MaxLength(500)] public string? Title { get; set; }
    public string ReviewText { get; set; } = "";
    public int Rating { get; set; }
    [MaxLength(20)] public string? StayDate { get; set; }
    public bool IsEligibleForResponse { get; set; } = true;
    public DateTime SubmittedAt { get; set; }
    public string? ReplyText { get; set; }
    public DateTime? ReplyTimestamp { get; set; }
    public bool IsReplied { get; set; } = false;
    public string? RawApiResponse { get; set; }
    public DateTime LastSyncedAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("tripadvisor_sync_logs")]
public class TripAdvisorSyncLog
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(20)] public string Status { get; set; } = "";
    [MaxLength(20)] public string TriggeredBy { get; set; } = "manual";
    public int ReviewsFetched { get; set; } = 0;
    public int NewReviews { get; set; } = 0;
    public int UpdatedReviews { get; set; } = 0;
    public int FailedReviews { get; set; } = 0;
    public int RetryCount { get; set; } = 0;
    public string? ErrorMessage { get; set; }
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
}
