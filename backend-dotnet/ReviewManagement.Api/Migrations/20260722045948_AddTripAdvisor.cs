using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ReviewManagement.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddTripAdvisor : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "tripadvisor_property_configs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    PropertyId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    PropertyName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    ReviewUrl = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Environment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ApiEnabled = table.Column<bool>(type: "bit", nullable: false),
                    AutoSyncEnabled = table.Column<bool>(type: "bit", nullable: false),
                    SyncIntervalMinutes = table.Column<int>(type: "int", nullable: false),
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
                    table.PrimaryKey("PK_tripadvisor_property_configs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "tripadvisor_reviews",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    PropertyId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ReviewId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    GuestName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ReviewText = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Rating = table.Column<int>(type: "int", nullable: false),
                    StayDate = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    IsEligibleForResponse = table.Column<bool>(type: "bit", nullable: false),
                    SubmittedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ReplyText = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ReplyTimestamp = table.Column<DateTime>(type: "datetime2", nullable: true),
                    IsReplied = table.Column<bool>(type: "bit", nullable: false),
                    RawApiResponse = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    LastSyncedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_tripadvisor_reviews", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "tripadvisor_sync_logs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    BusinessId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    HotelId = table.Column<string>(type: "nvarchar(36)", maxLength: 36, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    TriggeredBy = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ReviewsFetched = table.Column<int>(type: "int", nullable: false),
                    NewReviews = table.Column<int>(type: "int", nullable: false),
                    UpdatedReviews = table.Column<int>(type: "int", nullable: false),
                    FailedReviews = table.Column<int>(type: "int", nullable: false),
                    RetryCount = table.Column<int>(type: "int", nullable: false),
                    ErrorMessage = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    StartedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_tripadvisor_sync_logs", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_tripadvisor_property_configs_BusinessId_HotelId",
                table: "tripadvisor_property_configs",
                columns: new[] { "BusinessId", "HotelId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_tripadvisor_property_configs_PropertyId",
                table: "tripadvisor_property_configs",
                column: "PropertyId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_tripadvisor_reviews_HotelId_ReviewId",
                table: "tripadvisor_reviews",
                columns: new[] { "HotelId", "ReviewId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "tripadvisor_property_configs");

            migrationBuilder.DropTable(
                name: "tripadvisor_reviews");

            migrationBuilder.DropTable(
                name: "tripadvisor_sync_logs");
        }
    }
}
