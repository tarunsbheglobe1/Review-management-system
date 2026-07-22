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
}
