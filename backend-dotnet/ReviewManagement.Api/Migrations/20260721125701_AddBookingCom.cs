using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ReviewManagement.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddBookingCom : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "bookingcom_hotel_configs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BookingHotelId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    PropertyName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    Username = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    CredentialsEncrypted = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Environment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ApiBaseUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ApiEnabled = table.Column<bool>(type: "bit", nullable: false),
                    AutoSyncEnabled = table.Column<bool>(type: "bit", nullable: false),
                    ReviewSyncEnabled = table.Column<bool>(type: "bit", nullable: false),
                    ReplyEnabled = table.Column<bool>(type: "bit", nullable: false),
                    SyncIntervalMinutes = table.Column<int>(type: "int", nullable: false),
                    SyncCursor = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    LastSyncAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastSuccessfulSyncAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastError = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    HealthStatus = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    DeletedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bookingcom_hotel_configs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bookingcom_property_scores",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BookingHotelId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    OverallScore = table.Column<double>(type: "float", nullable: false),
                    ReviewCount = table.Column<int>(type: "int", nullable: false),
                    CleanScore = table.Column<double>(type: "float", nullable: true),
                    FacilitiesScore = table.Column<double>(type: "float", nullable: true),
                    ComfortScore = table.Column<double>(type: "float", nullable: true),
                    LocationScore = table.Column<double>(type: "float", nullable: true),
                    ServicesScore = table.Column<double>(type: "float", nullable: true),
                    StaffScore = table.Column<double>(type: "float", nullable: true),
                    ValueScore = table.Column<double>(type: "float", nullable: true),
                    LastUpdated = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bookingcom_property_scores", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bookingcom_reviews",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BookingHotelId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ReviewId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    ReservationId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    GuestName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    CountryCode = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: true),
                    LanguageCode = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: true),
                    IsGenius = table.Column<bool>(type: "bit", nullable: false),
                    Headline = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    PositiveReview = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    NegativeReview = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    OverallScore = table.Column<double>(type: "float", nullable: false),
                    CleanScore = table.Column<double>(type: "float", nullable: true),
                    FacilitiesScore = table.Column<double>(type: "float", nullable: true),
                    LocationScore = table.Column<double>(type: "float", nullable: true),
                    ServicesScore = table.Column<double>(type: "float", nullable: true),
                    StaffScore = table.Column<double>(type: "float", nullable: true),
                    ValueScore = table.Column<double>(type: "float", nullable: true),
                    CreatedTimestamp = table.Column<DateTime>(type: "datetime2", nullable: false),
                    LastChangedTimestamp = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ReplyText = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ReplyTimestamp = table.Column<DateTime>(type: "datetime2", nullable: true),
                    IsReplied = table.Column<bool>(type: "bit", nullable: false),
                    RawApiResponse = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    LastSyncedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bookingcom_reviews", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bookingcom_sync_logs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    TriggeredBy = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    ReviewsFetched = table.Column<int>(type: "int", nullable: false),
                    NewReviews = table.Column<int>(type: "int", nullable: false),
                    UpdatedReviews = table.Column<int>(type: "int", nullable: false),
                    FailedReviews = table.Column<int>(type: "int", nullable: false),
                    PagesFetched = table.Column<int>(type: "int", nullable: false),
                    StartedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Duration = table.Column<double>(type: "float", nullable: true),
                    ErrorMessage = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    RetryCount = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bookingcom_sync_logs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "user_property_access",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_property_access", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "bookingcom_review_logs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    ReviewId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    Event = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Message = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    RequestPayload = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ResponsePayload = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Success = table.Column<bool>(type: "bit", nullable: false),
                    UserId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bookingcom_review_logs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_bookingcom_review_logs_bookingcom_reviews_ReviewId",
                        column: x => x.ReviewId,
                        principalTable: "bookingcom_reviews",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_bookingcom_hotel_configs_BookingHotelId",
                table: "bookingcom_hotel_configs",
                column: "BookingHotelId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_bookingcom_hotel_configs_BusinessId_HotelId",
                table: "bookingcom_hotel_configs",
                columns: new[] { "BusinessId", "HotelId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_bookingcom_property_scores_BusinessId_HotelId",
                table: "bookingcom_property_scores",
                columns: new[] { "BusinessId", "HotelId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_bookingcom_review_logs_ReviewId",
                table: "bookingcom_review_logs",
                column: "ReviewId");

            migrationBuilder.CreateIndex(
                name: "IX_bookingcom_reviews_HotelId_ReviewId",
                table: "bookingcom_reviews",
                columns: new[] { "HotelId", "ReviewId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_user_property_access_UserId_HotelId",
                table: "user_property_access",
                columns: new[] { "UserId", "HotelId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "bookingcom_hotel_configs");

            migrationBuilder.DropTable(
                name: "bookingcom_property_scores");

            migrationBuilder.DropTable(
                name: "bookingcom_review_logs");

            migrationBuilder.DropTable(
                name: "bookingcom_sync_logs");

            migrationBuilder.DropTable(
                name: "user_property_access");

            migrationBuilder.DropTable(
                name: "bookingcom_reviews");
        }
    }
}
