using Microsoft.EntityFrameworkCore;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<SuperAdmin> SuperAdmins => Set<SuperAdmin>();
    public DbSet<GlobalSetting> GlobalSettings => Set<GlobalSetting>();
    public DbSet<SuperAdminAuditLog> SuperAdminAuditLogs => Set<SuperAdminAuditLog>();

    public DbSet<User> Users => Set<User>();

    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<TenantModule> TenantModules => Set<TenantModule>();
    public DbSet<Team> Teams => Set<Team>();
    public DbSet<TeamMember> TeamMembers => Set<TeamMember>();
    public DbSet<Plan> Plans => Set<Plan>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    public DbSet<Review> Reviews => Set<Review>();
    public DbSet<ReviewReply> ReviewReplies => Set<ReviewReply>();
    public DbSet<AiReplyHistory> AiReplyHistories => Set<AiReplyHistory>();
    public DbSet<SyncLog> SyncLogs => Set<SyncLog>();
    public DbSet<Notification> Notifications => Set<Notification>();

    public DbSet<Settings> Settings => Set<Settings>();
    public DbSet<GoogleAuth> GoogleAuths => Set<GoogleAuth>();

    public DbSet<BookingComHotelConfig> BookingComHotelConfigs => Set<BookingComHotelConfig>();
    public DbSet<BookingComReview> BookingComReviews => Set<BookingComReview>();
    public DbSet<BookingComPropertyScore> BookingComPropertyScores => Set<BookingComPropertyScore>();
    public DbSet<UserPropertyAccess> UserPropertyAccesses => Set<UserPropertyAccess>();
    public DbSet<BookingComSyncLog> BookingComSyncLogs => Set<BookingComSyncLog>();
    public DbSet<BookingComReviewLog> BookingComReviewLogs => Set<BookingComReviewLog>();

    public DbSet<TripAdvisorPropertyConfig> TripAdvisorPropertyConfigs => Set<TripAdvisorPropertyConfig>();
    public DbSet<TripAdvisorReview> TripAdvisorReviews => Set<TripAdvisorReview>();
    public DbSet<TripAdvisorSyncLog> TripAdvisorSyncLogs => Set<TripAdvisorSyncLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>().HasIndex(u => u.Email).IsUnique();
        modelBuilder.Entity<SuperAdmin>().HasIndex(s => s.Email).IsUnique();
        modelBuilder.Entity<GlobalSetting>().HasIndex(g => g.Section).IsUnique();
        modelBuilder.Entity<Business>().HasIndex(b => b.Slug).IsUnique();
        modelBuilder.Entity<Plan>().HasIndex(p => p.Slug).IsUnique();
        modelBuilder.Entity<Review>().HasIndex(r => r.GoogleReviewId).IsUnique();
        modelBuilder.Entity<ReviewReply>().HasIndex(r => r.ReviewId).IsUnique();
        modelBuilder.Entity<TeamMember>().HasIndex(t => new { t.TeamId, t.UserId }).IsUnique();
        modelBuilder.Entity<Settings>().HasIndex(s => new { s.BusinessId, s.Section });
        modelBuilder.Entity<TenantModule>().HasIndex(m => new { m.BusinessId, m.Module }).IsUnique();

        modelBuilder.Entity<BookingComHotelConfig>().HasIndex(c => new { c.BusinessId, c.HotelId }).IsUnique();
        modelBuilder.Entity<BookingComHotelConfig>().HasIndex(c => c.BookingHotelId).IsUnique();
        modelBuilder.Entity<BookingComReview>().HasIndex(r => new { r.HotelId, r.ReviewId }).IsUnique();
        modelBuilder.Entity<BookingComPropertyScore>().HasIndex(s => new { s.BusinessId, s.HotelId }).IsUnique();
        modelBuilder.Entity<UserPropertyAccess>().HasIndex(a => new { a.UserId, a.HotelId }).IsUnique();
        modelBuilder.Entity<TripAdvisorPropertyConfig>().HasIndex(c => new { c.BusinessId, c.HotelId }).IsUnique();
        modelBuilder.Entity<TripAdvisorPropertyConfig>().HasIndex(c => c.PropertyId).IsUnique();
        modelBuilder.Entity<TripAdvisorReview>().HasIndex(r => new { r.HotelId, r.ReviewId }).IsUnique();
        modelBuilder.Entity<BookingComReviewLog>()
            .HasOne<BookingComReview>()
            .WithMany(r => r.Logs)
            .HasForeignKey(l => l.ReviewId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Review>()
            .HasOne(r => r.Reply)
            .WithOne()
            .HasForeignKey<ReviewReply>(rr => rr.ReviewId)
            .HasPrincipalKey<Review>(r => r.Id)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Subscription>()
            .HasOne(s => s.Plan)
            .WithMany()
            .HasForeignKey(s => s.PlanId)
            .OnDelete(DeleteBehavior.NoAction);

        // Money/Float columns -> SQL Server float
        modelBuilder.Entity<Plan>().Property(p => p.Price).HasColumnType("float");
        modelBuilder.Entity<Review>().Property(r => r.SentimentScore).HasColumnType("float");
        modelBuilder.Entity<AiReplyHistory>().Property(a => a.ProcessingTime).HasColumnType("float");
        modelBuilder.Entity<SyncLog>().Property(s => s.Duration).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.OverallScore).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.CleanScore).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.FacilitiesScore).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.LocationScore).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.ServicesScore).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.StaffScore).HasColumnType("float");
        modelBuilder.Entity<BookingComReview>().Property(r => r.ValueScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.OverallScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.CleanScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.FacilitiesScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.ComfortScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.LocationScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.ServicesScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.StaffScore).HasColumnType("float");
        modelBuilder.Entity<BookingComPropertyScore>().Property(s => s.ValueScore).HasColumnType("float");
        modelBuilder.Entity<BookingComSyncLog>().Property(s => s.Duration).HasColumnType("float");

        // NVarChar(Max) for large text-y columns
        foreach (var (entity, prop) in new (Type, string)[]
        {
            (typeof(GlobalSetting), nameof(GlobalSetting.Data)),
            (typeof(SuperAdminAuditLog), nameof(SuperAdminAuditLog.OldValues)),
            (typeof(SuperAdminAuditLog), nameof(SuperAdminAuditLog.NewValues)),
            (typeof(Entities.Settings), nameof(Entities.Settings.Data)),
            (typeof(Review), nameof(Review.Text)),
            (typeof(Review), nameof(Review.Keywords)),
            (typeof(ReviewReply), nameof(ReviewReply.Text)),
            (typeof(AiReplyHistory), nameof(AiReplyHistory.GeneratedReply)),
            (typeof(AiReplyHistory), nameof(AiReplyHistory.Prompt)),
            (typeof(SyncLog), nameof(SyncLog.Errors)),
            (typeof(Notification), nameof(Notification.Message)),
            (typeof(Notification), nameof(Notification.Metadata)),
            (typeof(AuditLog), nameof(AuditLog.OldValues)),
            (typeof(AuditLog), nameof(AuditLog.NewValues)),
            (typeof(Team), nameof(Team.Description)),
            (typeof(Plan), nameof(Plan.Features)),
            (typeof(GoogleAuth), nameof(GoogleAuth.AccessToken)),
            (typeof(GoogleAuth), nameof(GoogleAuth.RefreshToken)),
            (typeof(TenantModule), nameof(TenantModule.Config)),
            (typeof(BookingComHotelConfig), nameof(BookingComHotelConfig.CredentialsEncrypted)),
            (typeof(BookingComHotelConfig), nameof(BookingComHotelConfig.SyncCursor)),
            (typeof(BookingComHotelConfig), nameof(BookingComHotelConfig.LastError)),
            (typeof(BookingComReview), nameof(BookingComReview.PositiveReview)),
            (typeof(BookingComReview), nameof(BookingComReview.NegativeReview)),
            (typeof(BookingComReview), nameof(BookingComReview.ReplyText)),
            (typeof(BookingComReview), nameof(BookingComReview.RawApiResponse)),
            (typeof(BookingComSyncLog), nameof(BookingComSyncLog.ErrorMessage)),
            (typeof(BookingComReviewLog), nameof(BookingComReviewLog.Message)),
            (typeof(BookingComReviewLog), nameof(BookingComReviewLog.RequestPayload)),
            (typeof(BookingComReviewLog), nameof(BookingComReviewLog.ResponsePayload)),
            (typeof(TripAdvisorPropertyConfig), nameof(TripAdvisorPropertyConfig.LastError)),
            (typeof(TripAdvisorReview), nameof(TripAdvisorReview.ReviewText)),
            (typeof(TripAdvisorReview), nameof(TripAdvisorReview.ReplyText)),
            (typeof(TripAdvisorReview), nameof(TripAdvisorReview.RawApiResponse)),
            (typeof(TripAdvisorSyncLog), nameof(TripAdvisorSyncLog.ErrorMessage)),
        })
        {
            modelBuilder.Entity(entity).Property(prop).HasColumnType("nvarchar(max)");
        }
    }
}
