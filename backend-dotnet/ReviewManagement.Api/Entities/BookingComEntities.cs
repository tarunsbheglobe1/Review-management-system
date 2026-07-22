using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("bookingcom_hotel_configs")]
public class BookingComHotelConfig
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(100)] public string BookingHotelId { get; set; } = "";
    [MaxLength(255)] public string? PropertyName { get; set; }
    [MaxLength(255)] public string? Username { get; set; }
    public string? CredentialsEncrypted { get; set; }
    [MaxLength(20)] public string Environment { get; set; } = "production";
    [MaxLength(500)] public string? ApiBaseUrl { get; set; }
    public bool ApiEnabled { get; set; } = false;
    public bool AutoSyncEnabled { get; set; } = false;
    public bool ReviewSyncEnabled { get; set; } = true;
    public bool ReplyEnabled { get; set; } = true;
    public int SyncIntervalMinutes { get; set; } = 30;
    public string? SyncCursor { get; set; }
    public DateTime? LastSyncAt { get; set; }
    public DateTime? LastSuccessfulSyncAt { get; set; }
    public string? LastError { get; set; }
    [MaxLength(20)] public string? HealthStatus { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
}

[Table("bookingcom_reviews")]
public class BookingComReview
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(100)] public string BookingHotelId { get; set; } = "";
    [MaxLength(255)] public string ReviewId { get; set; } = "";
    [MaxLength(255)] public string? ReservationId { get; set; }
    [MaxLength(255)] public string GuestName { get; set; } = "";
    [MaxLength(10)] public string? CountryCode { get; set; }
    [MaxLength(10)] public string? LanguageCode { get; set; }
    public bool IsGenius { get; set; } = false;
    [MaxLength(500)] public string? Headline { get; set; }
    public string? PositiveReview { get; set; }
    public string? NegativeReview { get; set; }
    public double OverallScore { get; set; }
    public double? CleanScore { get; set; }
    public double? FacilitiesScore { get; set; }
    public double? LocationScore { get; set; }
    public double? ServicesScore { get; set; }
    public double? StaffScore { get; set; }
    public double? ValueScore { get; set; }
    public DateTime CreatedTimestamp { get; set; }
    public DateTime LastChangedTimestamp { get; set; }
    public string? ReplyText { get; set; }
    public DateTime? ReplyTimestamp { get; set; }
    public bool IsReplied { get; set; } = false;
    public string? RawApiResponse { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastSyncedAt { get; set; } = DateTime.UtcNow;

    public List<BookingComReviewLog> Logs { get; set; } = new();
}

[Table("bookingcom_property_scores")]
public class BookingComPropertyScore
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(100)] public string BookingHotelId { get; set; } = "";
    public double OverallScore { get; set; } = 0;
    public int ReviewCount { get; set; } = 0;
    public double? CleanScore { get; set; }
    public double? FacilitiesScore { get; set; }
    public double? ComfortScore { get; set; }
    public double? LocationScore { get; set; }
    public double? ServicesScore { get; set; }
    public double? StaffScore { get; set; }
    public double? ValueScore { get; set; }
    public DateTime LastUpdated { get; set; } = DateTime.UtcNow;
}

[Table("user_property_access")]
public class UserPropertyAccess
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string UserId { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[Table("bookingcom_sync_logs")]
public class BookingComSyncLog
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(20)] public string Status { get; set; } = "";
    [MaxLength(50)] public string TriggeredBy { get; set; } = "cron";
    public int ReviewsFetched { get; set; } = 0;
    public int NewReviews { get; set; } = 0;
    public int UpdatedReviews { get; set; } = 0;
    public int FailedReviews { get; set; } = 0;
    public int PagesFetched { get; set; } = 0;
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public double? Duration { get; set; }
    public string? ErrorMessage { get; set; }
    public int RetryCount { get; set; } = 0;
}

[Table("bookingcom_review_logs")]
public class BookingComReviewLog
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string ReviewId { get; set; } = "";
    [MaxLength(36)] public string BusinessId { get; set; } = "";
    [MaxLength(36)] public string HotelId { get; set; } = "";
    [MaxLength(30)] public string Event { get; set; } = "";
    public string? Message { get; set; }
    public string? RequestPayload { get; set; }
    public string? ResponsePayload { get; set; }
    public bool Success { get; set; } = true;
    [MaxLength(36)] public string? UserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
