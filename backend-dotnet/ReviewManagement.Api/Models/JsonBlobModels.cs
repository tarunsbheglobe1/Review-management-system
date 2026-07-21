namespace ReviewManagement.Api.Models;

// Mirrors PropertyService.ts's Property shape — stored as a JSON array blob
// in Settings(section="properties"), not its own EF entity/table.
public class Property
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "New Property";
    public string PropertyType { get; set; } = "hotel";
    public string StarRating { get; set; } = "";
    public string Address { get; set; } = "";
    public string City { get; set; } = "";
    public string State { get; set; } = "";
    public string Country { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Email { get; set; } = "";
    public string Website { get; set; } = "";
    public string Description { get; set; } = "";
    public string ManagerName { get; set; } = "";
    public string ManagerTitle { get; set; } = "";
    public string AiInstructions { get; set; } = "";
    public string CreatedAt { get; set; } = "";
}

// Mirrors ReviewQrService.ts's ReviewQrCode shape — stored as a JSON array
// blob in Settings(section="review_qr_codes").
public class ReviewQrCode
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public string Channel { get; set; } = "custom";
    public string Url { get; set; } = "";
    public bool Auto { get; set; } = false;
    public string CreatedAt { get; set; } = "";
    public string UpdatedAt { get; set; } = "";
}
