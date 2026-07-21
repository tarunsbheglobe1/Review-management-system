using ReviewManagement.Api.Common;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Entities;

namespace ReviewManagement.Api.Services;

public class AuditLogOptions
{
    public string? UserId { get; set; }
    public string? BusinessId { get; set; }
    public string? SuperAdminId { get; set; }
    public string Action { get; set; } = "";
    public string EntityType { get; set; } = "";
    public string? EntityId { get; set; }
    public object? OldValues { get; set; }
    public object? NewValues { get; set; }
    public string? Description { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
}

public class AuditService
{
    private readonly AppDbContext _db;
    private readonly ILogger<AuditService> _logger;

    public AuditService(AppDbContext db, ILogger<AuditService> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task LogAsync(AuditLogOptions opts)
    {
        try
        {
            if (opts.SuperAdminId != null)
            {
                _db.SuperAdminAuditLogs.Add(new SuperAdminAuditLog
                {
                    Id = IdGen.NewId(),
                    SuperAdminId = opts.SuperAdminId,
                    Action = opts.Action,
                    EntityType = opts.EntityType,
                    EntityId = opts.EntityId,
                    Description = opts.Description,
                    OldValues = opts.OldValues != null ? System.Text.Json.JsonSerializer.Serialize(opts.OldValues) : null,
                    NewValues = opts.NewValues != null ? System.Text.Json.JsonSerializer.Serialize(opts.NewValues) : null,
                    IpAddress = opts.IpAddress,
                    UserAgent = opts.UserAgent,
                });
            }
            else
            {
                _db.AuditLogs.Add(new AuditLog
                {
                    Id = IdGen.NewId(),
                    UserId = opts.UserId,
                    BusinessId = opts.BusinessId,
                    Action = opts.Action,
                    EntityType = opts.EntityType,
                    EntityId = opts.EntityId,
                    OldValues = opts.OldValues != null ? System.Text.Json.JsonSerializer.Serialize(opts.OldValues) : null,
                    NewValues = opts.NewValues != null ? System.Text.Json.JsonSerializer.Serialize(opts.NewValues) : null,
                    IpAddress = opts.IpAddress,
                    UserAgent = opts.UserAgent,
                });
            }
            await _db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogWarning("AuditService.LogAsync failed (non-critical): {Error}", ex.Message);
        }
    }
}
