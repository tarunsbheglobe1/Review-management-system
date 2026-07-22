using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using ReviewManagement.Api.Data;
using ReviewManagement.Api.Services;
using ReviewManagement.Api.Services.BookingCom;
using ReviewManagement.Api.Services.Google;
using ReviewManagement.Api.Services.TripAdvisor;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Default")));

builder.Services.AddSingleton<JwtService>();
builder.Services.AddSingleton<EncryptionService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddScoped<AnalyticsService>();
builder.Services.AddScoped<SettingsBlobService>();
builder.Services.AddScoped<TenantService>();
builder.Services.AddHttpClient();

builder.Services.AddSingleton<BookingTokenAuthService>();
builder.Services.AddScoped<BookingAuthService>();
builder.Services.AddScoped<BookingApiClient>();
builder.Services.AddScoped<BookingAccessControlService>();
builder.Services.AddScoped<BookingComService>();
builder.Services.AddScoped<BookingDashboardService>();
builder.Services.AddScoped<GoogleOAuthService>();

builder.Services.AddScoped<TripAdvisorAuthService>();
builder.Services.AddScoped<TripAdvisorApiClient>();
builder.Services.AddScoped<TripAdvisorService>();

// Two separate JWT schemes with independent signing secrets — mirrors the
// Node app's JWT_SECRET (tenant users) vs SA_JWT_SECRET (superadmin console).
var jwtSecret = builder.Configuration["Jwt:Secret"]
    ?? throw new InvalidOperationException("Jwt:Secret is not configured");
var superAdminSecret = builder.Configuration["Jwt:SuperAdminSecret"]
    ?? throw new InvalidOperationException("Jwt:SuperAdminSecret is not configured");

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = "Tenant";
    options.DefaultChallengeScheme = "Tenant";
})
.AddJwtBearer("Tenant", options =>
{
    // Without this, the handler silently remaps short claim names ("role",
    // "name", etc.) to long ClaimTypes URIs, which breaks every
    // ClaimsPrincipal.FindFirst("role"/"name"/...) lookup in this app.
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = false,
        ValidateAudience = false,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(System.Text.Encoding.UTF8.GetBytes(jwtSecret)),
        NameClaimType = "name",
        RoleClaimType = "role",
    };
})
.AddJwtBearer("SuperAdmin", options =>
{
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = false,
        ValidateAudience = false,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(System.Text.Encoding.UTF8.GetBytes(superAdminSecret)),
        NameClaimType = "name",
        RoleClaimType = "role",
    };
});

builder.Services.AddAuthorization();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();

    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await DbSeeder.SeedAsync(db);
}

// Same-origin static file serving for frontend-static/ — no CORS needed since
// the API and the plain HTML/CSS/JS frontend share one origin/port. Placed
// before auth/routing so static asset requests short-circuit early.
var frontendPath = Path.Combine(builder.Environment.ContentRootPath, "..", "..", "frontend-static");
if (Directory.Exists(frontendPath))
{
    var frontendProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(Path.GetFullPath(frontendPath));
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = frontendProvider });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = frontendProvider });
}

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
