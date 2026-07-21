using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ReviewManagement.Api.Entities;

[Table("reviews")]
public class Review
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string? BusinessId { get; set; }
    [MaxLength(255)]
    public string GoogleReviewId { get; set; } = "";
    [MaxLength(255)]
    public string ReviewerName { get; set; } = "";
    [MaxLength(500)]
    public string? ReviewerPhotoUrl { get; set; }
    public int Rating { get; set; }
    public string Text { get; set; } = "";
    public DateTime PublishedAt { get; set; }
    [MaxLength(20)]
    public string Sentiment { get; set; } = "NEUTRAL";
    public double SentimentScore { get; set; } = 0.5;
    public string Keywords { get; set; } = "[]";
    [MaxLength(500)]
    public string? GoogleReviewUrl { get; set; }
    public bool IsSynced { get; set; } = true;
    public bool IsNew { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public ReviewReply? Reply { get; set; }
}

[Table("review_replies")]
public class ReviewReply
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)]
    public string ReviewId { get; set; } = "";
    public string Text { get; set; } = "";
    public bool IsAiGenerated { get; set; } = false;
    public bool PostedToGoogle { get; set; } = false;
    public DateTime? PostedAt { get; set; }
    [MaxLength(255)]
    public string? GoogleReplyId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

[Table("ai_reply_history")]
public class AiReplyHistory
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string? BusinessId { get; set; }
    [MaxLength(36)] public string ReviewId { get; set; } = "";
    [MaxLength(20)] public string Channel { get; set; } = "google";
    public string GeneratedReply { get; set; } = "";
    [MaxLength(50)] public string Tone { get; set; } = "";
    [MaxLength(100)] public string Model { get; set; } = "template";
    public string? Prompt { get; set; }
    public int? TokensUsed { get; set; }
    public double? ProcessingTime { get; set; }
    public bool WasUsed { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

[Table("sync_logs")]
public class SyncLog
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string? BusinessId { get; set; }
    [MaxLength(20)] public string Status { get; set; } = "";
    public int ReviewsSynced { get; set; } = 0;
    public int NewReviews { get; set; } = 0;
    public int UpdatedReviews { get; set; } = 0;
    public string? Errors { get; set; }
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public double? Duration { get; set; }
    [MaxLength(50)] public string TriggeredBy { get; set; } = "cron";
}

[Table("notifications")]
public class Notification
{
    [Key, MaxLength(36)]
    public string Id { get; set; } = "";
    [MaxLength(36)] public string? BusinessId { get; set; }
    [MaxLength(30)] public string Type { get; set; } = "";
    [MaxLength(255)] public string Title { get; set; } = "";
    public string Message { get; set; } = "";
    public bool IsRead { get; set; } = false;
    [MaxLength(36)] public string? ReviewId { get; set; }
    public string? Metadata { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
