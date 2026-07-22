using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services.BookingCom;

public class BookingDashboardService
{
    private readonly AppDbContext _db;

    public BookingDashboardService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<object> GetDashboardAsync(string businessId, string? hotelId, List<string>? restrictHotelIds)
    {
        var query = _db.BookingComReviews.Where(r => r.BusinessId == businessId);
        if (!string.IsNullOrEmpty(hotelId)) query = query.Where(r => r.HotelId == hotelId);
        else if (restrictHotelIds != null) query = query.Where(r => restrictHotelIds.Contains(r.HotelId));

        var now = DateTime.UtcNow;
        var reviews = await query.Select(r => new
        {
            r.OverallScore,
            r.CountryCode,
            r.LanguageCode,
            r.IsReplied,
            r.CreatedTimestamp,
            r.PositiveReview,
            r.NegativeReview,
        }).ToListAsync();

        var totalReviews = reviews.Count;
        var averageScore = totalReviews > 0 ? Round1(reviews.Sum(r => r.OverallScore) / totalReviews) : 0;

        var starBuckets = new Dictionary<string, int> { ["1"] = 0, ["2"] = 0, ["3"] = 0, ["4"] = 0, ["5"] = 0 };
        var positiveReviews = 0;
        var negativeReviews = 0;

        foreach (var r in reviews)
        {
            var bucket = BookingMapper.ScoreToStarBucket(r.OverallScore);
            starBuckets[bucket.ToString()]++;
            if (bucket >= 4) positiveReviews++;
            else if (bucket <= 2) negativeReviews++;
        }

        var repliedReviews = reviews.Count(r => r.IsReplied);
        var unansweredReviews = totalReviews - repliedReviews;

        var todayStart = StartOfDay(now);
        var weekStart = StartOfWeek(now);
        var monthStart = StartOfMonth(now);

        var todayReviews = reviews.Count(r => r.CreatedTimestamp >= todayStart);
        var weekReviews = reviews.Count(r => r.CreatedTimestamp >= weekStart);
        var monthReviews = reviews.Count(r => r.CreatedTimestamp >= monthStart);

        var countryDistribution = CountBy(reviews.Select(r => r.CountryCode));
        var languageDistribution = CountBy(reviews.Select(r => r.LanguageCode));

        var topComplaints = BookingKeywordAnalysis.ExtractTopKeywords(reviews.Select(r => r.NegativeReview));
        var topPositiveKeywords = BookingKeywordAnalysis.ExtractTopKeywords(reviews.Select(r => r.PositiveReview));

        var recentReviews = await query.OrderByDescending(r => r.CreatedTimestamp).Take(10).ToListAsync();
        var reviewTrend = GetDailyTrend(reviews.Select(r => r.CreatedTimestamp), 30);
        var avgScoreTrend = GetDailyAvgScoreTrend(reviews.Select(r => (r.CreatedTimestamp, r.OverallScore)), 30);

        var lastMonthStart = StartOfMonth(new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc).AddMonths(-1));
        var lastMonthReviews = reviews.Where(r => r.CreatedTimestamp >= lastMonthStart && r.CreatedTimestamp < monthStart).ToList();
        var lastMonthAvg = lastMonthReviews.Count > 0 ? Round1(lastMonthReviews.Sum(r => r.OverallScore) / lastMonthReviews.Count) : 0;

        List<BookingComPropertyScore> propertyScores;
        if (!string.IsNullOrEmpty(hotelId))
        {
            var s = await _db.BookingComPropertyScores.FirstOrDefaultAsync(x => x.BusinessId == businessId && x.HotelId == hotelId);
            propertyScores = s != null ? new List<BookingComPropertyScore> { s } : new();
        }
        else if (restrictHotelIds != null)
        {
            propertyScores = restrictHotelIds.Count > 0
                ? await _db.BookingComPropertyScores.Where(s => s.BusinessId == businessId && restrictHotelIds.Contains(s.HotelId)).ToListAsync()
                : new();
        }
        else
        {
            propertyScores = await _db.BookingComPropertyScores.Where(s => s.BusinessId == businessId).ToListAsync();
        }

        var overallScore = propertyScores.Count > 0 ? Round1(propertyScores.Sum(p => p.OverallScore) / propertyScores.Count) : averageScore;
        object? categoryScores = propertyScores.Count > 0
            ? new
            {
                clean = AvgOf(propertyScores.Select(p => p.CleanScore)),
                facilities = AvgOf(propertyScores.Select(p => p.FacilitiesScore)),
                comfort = AvgOf(propertyScores.Select(p => p.ComfortScore)),
                location = AvgOf(propertyScores.Select(p => p.LocationScore)),
                services = AvgOf(propertyScores.Select(p => p.ServicesScore)),
                staff = AvgOf(propertyScores.Select(p => p.StaffScore)),
                value = AvgOf(propertyScores.Select(p => p.ValueScore)),
            }
            : null;

        return new
        {
            overallScore,
            totalReviews,
            averageRating = averageScore,
            categoryScores,
            starBuckets,
            positiveReviews,
            negativeReviews,
            positiveReviewPercentage = totalReviews > 0 ? Round1((double)positiveReviews / totalReviews * 100) : 0,
            negativeReviewPercentage = totalReviews > 0 ? Round1((double)negativeReviews / totalReviews * 100) : 0,
            unansweredReviews,
            repliedReviews,
            replyRatePercent = totalReviews > 0 ? Round1((double)repliedReviews / totalReviews * 100) : 0,
            todayReviews,
            weekReviews,
            monthReviews,
            recentReviews,
            reviewTrend,
            averageScoreTrend = avgScoreTrend,
            countryDistribution,
            languageDistribution,
            topComplaints = topComplaints.Select(k => new { keyword = k.Keyword, count = k.Count }),
            topPositiveKeywords = topPositiveKeywords.Select(k => new { keyword = k.Keyword, count = k.Count }),
            monthlyComparison = new { thisMonth = monthReviews, thisMonthAvgScore = averageScore, lastMonthAvgScore = lastMonthAvg },
        };
    }

    private static double Round1(double n) => Math.Round(n * 10) / 10;

    private static double? AvgOf(IEnumerable<double?> values)
    {
        var present = values.Where(v => v.HasValue).Select(v => v!.Value).ToList();
        return present.Count == 0 ? null : Round1(present.Sum() / present.Count);
    }

    private static List<object> CountBy(IEnumerable<string?> values)
    {
        var map = new Dictionary<string, int>();
        foreach (var v in values)
        {
            if (string.IsNullOrEmpty(v)) continue;
            map[v] = map.GetValueOrDefault(v) + 1;
        }
        return map.OrderByDescending(kv => kv.Value).Select(kv => (object)new { label = kv.Key, count = kv.Value }).ToList();
    }

    private static List<object> GetDailyTrend(IEnumerable<DateTime> timestamps, int days)
    {
        var since = DateTime.UtcNow.AddDays(-days);
        var byDay = new Dictionary<string, int>();
        foreach (var t in timestamps.Where(t => t >= since))
        {
            var key = t.ToString("yyyy-MM-dd");
            byDay[key] = byDay.GetValueOrDefault(key) + 1;
        }
        return byDay.OrderBy(kv => kv.Key).Select(kv => (object)new { date = kv.Key, count = kv.Value }).ToList();
    }

    private static List<object> GetDailyAvgScoreTrend(IEnumerable<(DateTime CreatedTimestamp, double OverallScore)> rows, int days)
    {
        var since = DateTime.UtcNow.AddDays(-days);
        var byDay = new Dictionary<string, (double Sum, int Count)>();
        foreach (var (t, score) in rows.Where(r => r.CreatedTimestamp >= since))
        {
            var key = t.ToString("yyyy-MM-dd");
            var entry = byDay.GetValueOrDefault(key, (0, 0));
            byDay[key] = (entry.Sum + score, entry.Count + 1);
        }
        return byDay.OrderBy(kv => kv.Key).Select(kv => (object)new { date = kv.Key, averageScore = Round1(kv.Value.Sum / kv.Value.Count) }).ToList();
    }

    private static DateTime StartOfDay(DateTime d) => new(d.Year, d.Month, d.Day, 0, 0, 0, DateTimeKind.Utc);
    private static DateTime StartOfWeek(DateTime d)
    {
        var start = StartOfDay(d);
        return start.AddDays(-(int)start.DayOfWeek);
    }
    private static DateTime StartOfMonth(DateTime d) => new(d.Year, d.Month, 1, 0, 0, 0, DateTimeKind.Utc);
}
