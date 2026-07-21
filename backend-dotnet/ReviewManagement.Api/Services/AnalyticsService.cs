using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Data;

namespace ReviewManagement.Api.Services;

// Phase 1: Google-only port of UnifiedReviewAnalytics.ts. The other channels
// (Booking.com/Expedia/Agoda/TripAdvisor/Airbnb) aren't modeled yet — their
// per-channel breakdown fields are always zero until Phase 2 adds those tables.
public static class RangeKeys
{
    public static readonly string[] Keys = { "7d", "15d", "thisMonth", "lastMonth", "thisYear", "lastYear", "all" };
    public static readonly Dictionary<string, string> Labels = new()
    {
        ["7d"] = "Last 7 Days",
        ["15d"] = "Last 15 Days",
        ["thisMonth"] = "This Month",
        ["lastMonth"] = "Last Month",
        ["thisYear"] = "This Year",
        ["lastYear"] = "Last Year",
        ["all"] = "All Time",
    };

    public static bool IsRangeKey(string? value) => value != null && Keys.Contains(value);

    public static (DateTime start, DateTime end) Resolve(string key, DateTime? nowOverride = null)
    {
        var now = nowOverride ?? DateTime.UtcNow;
        var dayStart = new DateTime(now.Year, now.Month, now.Day, 0, 0, 0, DateTimeKind.Utc);
        return key switch
        {
            "7d" => (dayStart.AddDays(-6), now),
            "15d" => (dayStart.AddDays(-14), now),
            "thisMonth" => (new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc), now),
            "lastMonth" => (new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc).AddMonths(-1),
                             new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc)),
            "thisYear" => (new DateTime(now.Year, 1, 1, 0, 0, 0, DateTimeKind.Utc), now),
            "lastYear" => (new DateTime(now.Year - 1, 1, 1, 0, 0, 0, DateTimeKind.Utc),
                            new DateTime(now.Year, 1, 1, 0, 0, 0, DateTimeKind.Utc)),
            _ => (new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc), now),
        };
    }
}

public class UnifiedReview
{
    public DateTime Date { get; set; }
    public double Rating5 { get; set; }
    public int RatingBucket { get; set; }
    public string Sentiment { get; set; } = "NEUTRAL"; // POSITIVE | NEGATIVE | NEUTRAL
    public string Channel { get; set; } = "google";
    public bool IsReplied { get; set; }
    public DateTime? RepliedAt { get; set; }
    public List<string> PositiveTokens { get; set; } = new();
    public List<string> NegativeTokens { get; set; } = new();
}

public class ReviewSummaryStats
{
    public int TotalReviews { get; set; }
    public double AverageRating { get; set; }
    public int PositiveCount { get; set; }
    public int NegativeCount { get; set; }
    public int NeutralCount { get; set; }
    public int RepliedCount { get; set; }
    public int UnrepliedCount { get; set; }
    public double ReplyRate { get; set; }
    public double? AvgReplyTimeHours { get; set; }
}

public class AnalyticsService
{
    private readonly AppDbContext _db;
    public AnalyticsService(AppDbContext db) { _db = db; }

    public static string RatingBucketToSentiment(int bucket) => bucket >= 4 ? "POSITIVE" : bucket <= 2 ? "NEGATIVE" : "NEUTRAL";

    public async Task<List<UnifiedReview>> FetchUnifiedReviewsAsync(string businessId, DateTime? since = null)
    {
        var query = _db.Reviews.Where(r => r.BusinessId == businessId);
        if (since.HasValue) query = query.Where(r => r.PublishedAt >= since.Value);
        var rows = await query.Select(r => new
        {
            r.PublishedAt,
            r.Rating,
            r.Sentiment,
            r.Keywords,
            HasReply = r.Reply != null,
            ReplyCreatedAt = r.Reply != null ? r.Reply.CreatedAt : (DateTime?)null,
        }).ToListAsync();

        return rows.Select(r =>
        {
            var sentiment = r.Sentiment == "POSITIVE" || r.Sentiment == "NEGATIVE" ? r.Sentiment : "NEUTRAL";
            List<string> keywords = new();
            try
            {
                var parsed = System.Text.Json.JsonSerializer.Deserialize<List<string>>(r.Keywords);
                if (parsed != null) keywords = parsed;
            }
            catch { /* malformed keywords blob — treat as empty */ }
            var bucket = Math.Min(5, Math.Max(1, (int)Math.Round((double)r.Rating)));
            return new UnifiedReview
            {
                Date = r.PublishedAt,
                Rating5 = r.Rating,
                RatingBucket = bucket,
                Sentiment = sentiment,
                Channel = "google",
                IsReplied = r.HasReply,
                RepliedAt = r.ReplyCreatedAt,
                PositiveTokens = sentiment == "POSITIVE" ? keywords : new(),
                NegativeTokens = sentiment == "NEGATIVE" ? keywords : new(),
            };
        }).ToList();
    }

    public static DateTime GetDateFilter(string period)
    {
        var now = DateTime.UtcNow;
        return period switch
        {
            "7d" => now.AddDays(-7),
            "30d" => now.AddDays(-30),
            "90d" => now.AddDays(-90),
            _ => new DateTime(now.Year - 1, now.Month, now.Day, 0, 0, 0, DateTimeKind.Utc),
        };
    }

    public static string MonthKey(DateTime d) => $"{d.Year}-{d.Month:D2}";

    public static ReviewSummaryStats Summarize(List<UnifiedReview> rows)
    {
        var total = rows.Count;
        var positive = rows.Count(r => r.Sentiment == "POSITIVE");
        var negative = rows.Count(r => r.Sentiment == "NEGATIVE");
        var neutral = total - positive - negative;
        var replied = rows.Count(r => r.IsReplied);
        var unreplied = total - replied;
        var avgRating = total > 0 ? rows.Sum(r => r.Rating5) / total : 0;
        var replyRate = total > 0 ? Math.Round((double)replied / total * 1000) / 10 : 0;

        var durations = rows.Where(r => r.RepliedAt.HasValue && r.RepliedAt.Value >= r.Date)
            .Select(r => (r.RepliedAt!.Value - r.Date).TotalMilliseconds).ToList();
        double? avgReplyHours = durations.Count > 0
            ? Math.Round(durations.Average() / 3_600_000 * 10) / 10
            : null;

        return new ReviewSummaryStats
        {
            TotalReviews = total,
            AverageRating = Math.Round(avgRating * 100) / 100,
            PositiveCount = positive,
            NegativeCount = negative,
            NeutralCount = neutral,
            RepliedCount = replied,
            UnrepliedCount = unreplied,
            ReplyRate = replyRate,
            AvgReplyTimeHours = avgReplyHours,
        };
    }
}
