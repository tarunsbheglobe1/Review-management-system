using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services.TripAdvisor;

public static class TripAdvisorMapper
{
    // TripAdvisor's rating is already 1-5 (Excellent..Terrible) — defensive clamp.
    private static int NormalizeRating(int rawValue) => Math.Min(5, Math.Max(1, rawValue));

    public static void ApplyRawReviewToNewEntity(Entities.TripAdvisorReview target, TripAdvisorRawReview raw, string businessId, string hotelId, string propertyId)
    {
        target.BusinessId = businessId;
        target.HotelId = hotelId;
        target.PropertyId = propertyId;
        target.ReviewId = raw.Id;
        ApplyRawReviewFields(target, raw);
        target.LastSyncedAt = DateTime.UtcNow;
    }

    public static void ApplyRawReviewToExistingEntity(Entities.TripAdvisorReview target, TripAdvisorRawReview raw)
    {
        ApplyRawReviewFields(target, raw);
        target.UpdatedAt = DateTime.UtcNow;
        target.LastSyncedAt = DateTime.UtcNow;
    }

    private static void ApplyRawReviewFields(Entities.TripAdvisorReview target, TripAdvisorRawReview raw)
    {
        target.GuestName = raw.GuestName;
        target.Title = raw.Title;
        target.ReviewText = raw.ReviewText;
        target.Rating = NormalizeRating(raw.Rating);
        target.StayDate = raw.StayDate;
        target.IsEligibleForResponse = raw.IsEligibleForResponse;
        target.SubmittedAt = DateTime.TryParse(raw.SubmittedAt, System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var submitted)
            ? submitted : DateTime.UtcNow;
        target.ReplyText = raw.ReplyText;
        target.ReplyTimestamp = !string.IsNullOrEmpty(raw.ReplyTimestamp) && DateTime.TryParse(raw.ReplyTimestamp,
            System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var replyTs)
            ? replyTs : null;
        target.IsReplied = !string.IsNullOrEmpty(raw.ReplyText);
        target.RawApiResponse = System.Text.Json.JsonSerializer.Serialize(raw);
    }

    public static bool HasReviewChanged(Entities.TripAdvisorReview existing, TripAdvisorRawReview raw)
    {
        return existing.Title != raw.Title ||
               existing.ReviewText != raw.ReviewText ||
               existing.Rating != NormalizeRating(raw.Rating) ||
               existing.IsEligibleForResponse != raw.IsEligibleForResponse ||
               existing.IsReplied != !string.IsNullOrEmpty(raw.ReplyText) ||
               existing.ReplyText != raw.ReplyText;
    }
}
