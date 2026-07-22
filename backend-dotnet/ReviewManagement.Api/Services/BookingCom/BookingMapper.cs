using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services.BookingCom;

public static class BookingMapper
{
    // Booking.com scores are 0-10; bucket into a 1-5 "star" tile for the
    // dashboard, matching the spec's "5 Star / 4 Star / ... 1 Star" tiles.
    public static int ScoreToStarBucket(double score)
    {
        var bucket = (int)Math.Ceiling(score / 2);
        return Math.Min(5, Math.Max(1, bucket));
    }

    public static double NormalizeScore(double? score)
    {
        if (score == null || double.IsNaN(score.Value)) return 0;
        return Math.Min(10, Math.Max(0, Math.Round(score.Value * 100) / 100));
    }

    // Booking.com timestamps are "YYYY-MM-DD HH:mm:ss" (UTC, no offset) — parse
    // explicitly rather than trusting locale-dependent Date parsing.
    public static DateTime ParseBookingTimestamp(string? value)
    {
        if (string.IsNullOrEmpty(value)) return DateTime.UtcNow;
        var iso = value.Contains('T') ? value : value.Replace(" ", "T") + "Z";
        return DateTime.TryParse(iso, System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var dt)
            ? dt : DateTime.UtcNow;
    }

    public static void ApplyRawReviewToNewEntity(BookingComReview target, BookingRawReview raw, string businessId, string hotelId, string bookingHotelId)
    {
        target.BusinessId = businessId;
        target.HotelId = hotelId;
        target.BookingHotelId = bookingHotelId;
        target.ReviewId = raw.ReviewId;
        target.ReservationId = raw.ReservationId;
        ApplyRawReviewFields(target, raw);
        target.LastSyncedAt = DateTime.UtcNow;
    }

    public static void ApplyRawReviewToExistingEntity(BookingComReview target, BookingRawReview raw)
    {
        ApplyRawReviewFields(target, raw);
        target.UpdatedAt = DateTime.UtcNow;
        target.LastSyncedAt = DateTime.UtcNow;
    }

    private static void ApplyRawReviewFields(BookingComReview target, BookingRawReview raw)
    {
        var name = raw.Reviewer?["name"]?.ToString()?.Trim();
        target.GuestName = !string.IsNullOrEmpty(name) ? name : "Anonymous Guest";
        target.CountryCode = raw.Reviewer?["country_code"]?.ToString();
        target.LanguageCode = raw.Content?["language_code"]?.ToString();
        target.IsGenius = raw.Reviewer?["is_genius"]?.GetValue<bool>() ?? false;
        target.Headline = raw.Content?["headline"]?.ToString();
        target.PositiveReview = raw.Content?["positive"]?.ToString();
        target.NegativeReview = raw.Content?["negative"]?.ToString();
        target.OverallScore = NormalizeScore(raw.Scoring?["review_score"]?.GetValue<double>());
        target.CleanScore = raw.Scoring?["clean"]?.GetValue<double?>();
        target.FacilitiesScore = raw.Scoring?["facilities"]?.GetValue<double?>();
        target.LocationScore = raw.Scoring?["location"]?.GetValue<double?>();
        target.ServicesScore = raw.Scoring?["services"]?.GetValue<double?>();
        target.StaffScore = raw.Scoring?["staff"]?.GetValue<double?>();
        target.ValueScore = raw.Scoring?["value"]?.GetValue<double?>();
        target.CreatedTimestamp = ParseBookingTimestamp(raw.CreatedTimestamp);
        target.LastChangedTimestamp = ParseBookingTimestamp(raw.LastChangeTimestamp);
        target.ReplyText = raw.Reply?["text"]?.ToString();
        var replyChanged = raw.Reply?["last_change_timestamp"]?.ToString();
        target.ReplyTimestamp = !string.IsNullOrEmpty(replyChanged) ? ParseBookingTimestamp(replyChanged) : null;
        target.IsReplied = !string.IsNullOrEmpty(raw.Reply?["text"]?.ToString());
        target.RawApiResponse = System.Text.Json.JsonSerializer.Serialize(raw);
    }

    public static bool HasReviewChanged(BookingComReview existing, BookingRawReview raw)
    {
        var rawLastChanged = ParseBookingTimestamp(raw.LastChangeTimestamp);
        var name = raw.Reviewer?["name"]?.ToString()?.Trim();
        var guestName = !string.IsNullOrEmpty(name) ? name : "Anonymous Guest";
        var positive = raw.Content?["positive"]?.ToString();
        var negative = raw.Content?["negative"]?.ToString();
        var replyText = raw.Reply?["text"]?.ToString();
        var isReplied = !string.IsNullOrEmpty(replyText);

        return existing.LastChangedTimestamp != rawLastChanged ||
               existing.GuestName != guestName ||
               existing.OverallScore != NormalizeScore(raw.Scoring?["review_score"]?.GetValue<double>()) ||
               existing.PositiveReview != positive ||
               existing.NegativeReview != negative ||
               existing.IsReplied != isReplied ||
               existing.ReplyText != replyText;
    }
}
