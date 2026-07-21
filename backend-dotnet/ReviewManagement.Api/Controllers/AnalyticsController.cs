using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;

namespace ReviewManagement.Api.Controllers;

// Phase 1: every endpoint here only aggregates Google reviews (the only
// channel modeled so far). Other-channel breakdown fields (booking, expedia,
// agoda, tripadvisor) are always present but zeroed, matching the shape the
// frontend already expects — Phase 2 fills them in once those tables exist.
[ApiController]
[Route("api/analytics")]
[Authorize(AuthenticationSchemes = "Tenant")]
public class AnalyticsController : ControllerBase
{
    private readonly AnalyticsService _analytics;
    private readonly AppDbContext _db;

    public AnalyticsController(AnalyticsService analytics, AppDbContext db)
    {
        _analytics = analytics;
        _db = db;
    }

    private IActionResult? RequireTenant(out string businessId)
    {
        businessId = User.GetBusinessId() ?? "";
        if (string.IsNullOrEmpty(businessId))
            return StatusCode(403, ApiResponse<object?>.Fail("No tenant context — associate your account with a business first"));
        return null;
    }

    private static object EmptyChannelSummary() => new
    {
        totalReviews = 0, averageRating = 0.0, positiveCount = 0, negativeCount = 0, neutralCount = 0,
        repliedCount = 0, unrepliedCount = 0, replyRate = 0.0, avgReplyTimeHours = (double?)null,
    };

    [HttpGet("summary")]
    public async Task<IActionResult> Summary([FromQuery] string? range)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var rangeKey = RangeKeys.IsRangeKey(range) ? range! : "7d";
        var (start, end) = RangeKeys.Resolve(rangeKey);

        var all = await _analytics.FetchUnifiedReviewsAsync(businessId);
        var inRange = all.Where(r => r.Date >= start && r.Date < end).ToList();
        var google = inRange.Where(r => r.Channel == "google").ToList();

        var now = DateTime.UtcNow;
        var thisMonthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var lastMonthStart = thisMonthStart.AddMonths(-1);

        var newThisMonth = all.Count(r => r.Date >= thisMonthStart);
        var newLastMonth = all.Count(r => r.Date >= lastMonthStart && r.Date < thisMonthStart);
        var reviewGrowth = newLastMonth > 0 ? Math.Round((double)(newThisMonth - newLastMonth) / newLastMonth * 1000) / 10 : 0;

        var summary = AnalyticsService.Summarize(inRange);

        return Ok(ApiResponse<object>.Ok(new
        {
            summary.TotalReviews,
            summary.AverageRating,
            summary.PositiveCount,
            summary.NegativeCount,
            summary.NeutralCount,
            summary.RepliedCount,
            summary.UnrepliedCount,
            summary.ReplyRate,
            summary.AvgReplyTimeHours,
            totalReviewsAllTime = all.Count,
            range = new { key = rangeKey, label = RangeKeys.Labels[rangeKey], start = start.ToString("o"), end = end.ToString("o") },
            reviewGrowth,
            newThisMonth,
            channels = new
            {
                google = AnalyticsService.Summarize(google),
                booking = EmptyChannelSummary(),
                expedia = EmptyChannelSummary(),
                agoda = EmptyChannelSummary(),
                tripadvisor = EmptyChannelSummary(),
            },
        }));
    }

    [HttpGet("trends")]
    public async Task<IActionResult> Trends([FromQuery] string period = "1y")
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var since = AnalyticsService.GetDateFilter(period);
        var rows = await _analytics.FetchUnifiedReviewsAsync(businessId, since);

        var buckets = new SortedDictionary<string, (int reviews, double totalRating, int positive, int negative, int neutral, int google)>();
        foreach (var r in rows)
        {
            var key = AnalyticsService.MonthKey(r.Date);
            (int reviews, double totalRating, int positive, int negative, int neutral, int google) b =
                buckets.TryGetValue(key, out var existing) ? existing : (0, 0.0, 0, 0, 0, 0);
            b.reviews++;
            b.totalRating += r.Rating5;
            if (r.Sentiment == "POSITIVE") b.positive++;
            else if (r.Sentiment == "NEGATIVE") b.negative++;
            else b.neutral++;
            if (r.Channel == "google") b.google++;
            buckets[key] = b;
        }

        var data = buckets.Select(kv => new
        {
            date = kv.Key,
            reviews = kv.Value.reviews,
            avgRating = kv.Value.reviews > 0 ? Math.Round(kv.Value.totalRating / kv.Value.reviews * 100) / 100 : 0,
            positive = kv.Value.positive,
            negative = kv.Value.negative,
            neutral = kv.Value.neutral,
            googleReviews = kv.Value.google,
            bookingReviews = 0,
            expediaReviews = 0,
            agodaReviews = 0,
            tripadvisorReviews = 0,
        });

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("rating-distribution")]
    public async Task<IActionResult> RatingDistribution([FromQuery] string? range)
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var rangeKey = RangeKeys.IsRangeKey(range) ? range! : "7d";
        var (start, end) = RangeKeys.Resolve(rangeKey);

        var all = await _analytics.FetchUnifiedReviewsAsync(businessId);
        var rows = all.Where(r => r.Date >= start && r.Date < end).ToList();
        var total = rows.Count;

        var data = new[] { 5, 4, 3, 2, 1 }.Select(rating =>
        {
            var matching = rows.Where(r => r.RatingBucket == rating).ToList();
            var count = matching.Count;
            return new
            {
                rating,
                count,
                percentage = total > 0 ? Math.Round((double)count / total * 1000) / 10 : 0,
                google = matching.Count(r => r.Channel == "google"),
                booking = 0,
                expedia = 0,
                agoda = 0,
                tripadvisor = 0,
            };
        });

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("sentiment-trends")]
    public async Task<IActionResult> SentimentTrends([FromQuery] string period = "1y")
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var since = AnalyticsService.GetDateFilter(period);
        var rows = await _analytics.FetchUnifiedReviewsAsync(businessId, since);

        var buckets = new SortedDictionary<string, (int total, int positive, int negative, int neutral)>();
        foreach (var r in rows)
        {
            var key = AnalyticsService.MonthKey(r.Date);
            (int total, int positive, int negative, int neutral) b =
                buckets.TryGetValue(key, out var existing) ? existing : (0, 0, 0, 0);
            b.total++;
            if (r.Sentiment == "POSITIVE") b.positive++;
            else if (r.Sentiment == "NEGATIVE") b.negative++;
            else b.neutral++;
            buckets[key] = b;
        }

        var data = buckets.Select(kv => new
        {
            date = kv.Key,
            positive = kv.Value.total > 0 ? (int)Math.Round((double)kv.Value.positive / kv.Value.total * 100) : 0,
            negative = kv.Value.total > 0 ? (int)Math.Round((double)kv.Value.negative / kv.Value.total * 100) : 0,
            neutral = kv.Value.total > 0 ? (int)Math.Round((double)kv.Value.neutral / kv.Value.total * 100) : 0,
        });

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("keywords")]
    public async Task<IActionResult> Keywords()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var rows = await _analytics.FetchUnifiedReviewsAsync(businessId);

        var freq = new Dictionary<string, (int count, int positive, int negative, HashSet<string> sources)>();
        void Tally(IEnumerable<string> words, string channel, bool isPositive)
        {
            foreach (var kw in words)
            {
                if (string.IsNullOrEmpty(kw)) continue;
                (int count, int positive, int negative, HashSet<string> sources) f =
                    freq.TryGetValue(kw, out var existing) ? existing : (0, 0, 0, new HashSet<string>());
                f.count++;
                if (isPositive) f.positive++; else f.negative++;
                f.sources.Add(channel);
                freq[kw] = f;
            }
        }

        foreach (var r in rows)
        {
            Tally(r.PositiveTokens, r.Channel, true);
            Tally(r.NegativeTokens, r.Channel, false);
        }

        var data = freq.Select(kv => new
        {
            word = kv.Key,
            count = kv.Value.count,
            sentiment = kv.Value.positive >= kv.Value.negative ? "positive" : "negative",
            channels = kv.Value.sources.ToList(),
        })
        .OrderByDescending(x => x.count)
        .Take(20);

        return Ok(ApiResponse<object>.Ok(data));
    }

    [HttpGet("monthly-comparison")]
    public async Task<IActionResult> MonthlyComparison()
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        var now = DateTime.UtcNow;
        var since = new DateTime(now.Year - 1, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        if (now.Month - 5 < 1) since = new DateTime(now.Year - 2, now.Month - 5 + 12, 1, 0, 0, 0, DateTimeKind.Utc);
        else since = new DateTime(now.Year - 1, now.Month - 5, 1, 0, 0, 0, DateTimeKind.Utc);

        var rows = await _analytics.FetchUnifiedReviewsAsync(businessId, since);

        var data = new List<object>();
        for (var i = 5; i >= 0; i--)
        {
            var d = FirstOfMonth(now, -i);
            var dLast = FirstOfMonth(now, -i).AddYears(-1);
            var dEnd = d.AddMonths(1);
            var dLastEnd = dLast.AddMonths(1);

            var thisYearRows = rows.Where(r => r.Date >= d && r.Date < dEnd).ToList();
            var lastYearRows = rows.Where(r => r.Date >= dLast && r.Date < dLastEnd).ToList();

            data.Add(new
            {
                month = d.ToString("MMM"),
                thisYear = thisYearRows.Count,
                lastYear = lastYearRows.Count,
                thisYearGoogle = thisYearRows.Count(r => r.Channel == "google"),
                thisYearBooking = 0,
                thisYearExpedia = 0,
                thisYearAgoda = 0,
                thisYearTripadvisor = 0,
            });
        }

        return Ok(ApiResponse<object>.Ok(data));
    }

    private static DateTime FirstOfMonth(DateTime now, int monthOffset)
    {
        var total = now.Year * 12 + (now.Month - 1) + monthOffset;
        var year = total / 12;
        var month = total % 12 + 1;
        return new DateTime(year, month, 1, 0, 0, 0, DateTimeKind.Utc);
    }

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] string? range, [FromQuery] string format = "csv")
    {
        var guard = RequireTenant(out var businessId); if (guard != null) return guard;
        if (format != "csv") return BadRequest(ApiResponse<object?>.Fail("Unsupported format. Use csv."));

        var rangeKey = RangeKeys.IsRangeKey(range) ? range! : "all";
        var (start, end) = RangeKeys.Resolve(rangeKey);

        // Phase 1: Google is the only modeled channel, so this export is a
        // subset of the eventual multi-channel report — same column layout,
        // other channels' rows simply don't exist yet.
        var googleReviews = await _db.Reviews
            .Where(r => r.BusinessId == businessId && r.PublishedAt >= start && r.PublishedAt < end)
            .Include(r => r.Reply)
            .OrderByDescending(r => r.PublishedAt)
            .Select(r => new ExportRow(
                r.ReviewerName, r.Rating, r.PublishedAt,
                r.Reply != null, r.Reply != null ? r.Reply.CreatedAt : (DateTime?)null,
                r.Text, r.Reply != null ? r.Reply.Text : ""))
            .ToListAsync();

        string Escape(string s) => $"\"{s.Replace("\"", "\"\"")}\"";
        var header = "Channel,Reviewer,Rating (out of 5),Date,Replied,Reply Date,Review Text,Reply Text";
        var csvRows = googleReviews.OrderByDescending(r => r.Date).Select(r => string.Join(",", new[]
        {
            "Google", Escape(r.Reviewer), r.Rating.ToString(), r.Date.ToString("o"),
            r.IsReplied ? "Yes" : "No", r.RepliedAt?.ToString("o") ?? "", Escape(r.Text), Escape(r.ReplyText),
        }));

        var csv = string.Join("\n", new[] { header }.Concat(csvRows));
        return File(System.Text.Encoding.UTF8.GetBytes(csv), "text/csv", $"review-report-{rangeKey}-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}.csv");
    }

    private record ExportRow(string Reviewer, double Rating, DateTime Date, bool IsReplied, DateTime? RepliedAt, string Text, string ReplyText);
}
