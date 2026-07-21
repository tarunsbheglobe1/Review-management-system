# eGlobe Review Management System

Review management platform: a static HTML/CSS/JavaScript frontend served by
an ASP.NET Core 8 Web API, backed by Microsoft SQL Server 2022 via EF Core.

## Project structure

```
backend-dotnet/   ASP.NET Core 8 Web API (C#, MVC controllers, no Razor views)
                  — serves /api/* and the frontend-static/ files from one
                  process/port (no CORS needed)
frontend-static/  Static HTML, CSS, and vanilla JavaScript frontend
                  (Bootstrap 5, no build step)
backend/          Legacy Express.js/TypeScript API — kept on disk for
                  reference only, no longer used
database/         Legacy SQL scripts — stale, do not use (see backend-dotnet
                  EF Core migrations instead)
```

## Prerequisites

- .NET 8 SDK
- Microsoft SQL Server 2022 (local instance or remote)

## Quick start

```bash
git clone git@github.com:tarunsbheglobe1/Review-management-system.git
cd Review-management-system

# 1. Local config — copy the example and fill in your own secrets
cd backend-dotnet/ReviewManagement.Api
cp appsettings.Development.json.example appsettings.Development.json
# edit appsettings.Development.json: Jwt:Secret, Jwt:SuperAdminSecret, Encryption:Key

# 2. Point ConnectionStrings:Default (in appsettings.json or your local
#    appsettings.Development.json) at your SQL Server, then create the schema
dotnet ef database update

# 3. Run — this serves both the API and the frontend
dotnet run --urls http://localhost:5080
```

Open http://localhost:5080/login.html. The API and frontend share the same
origin (`http://localhost:5080/api/...`) — see `frontend-static/js/core/config.js`.

On first run in Development, a demo super admin and a demo tenant + owner
are seeded automatically (see [Test credentials](#test-credentials)).

See [SETUP.md](SETUP.md) for detailed step-by-step setup, including SQL
Server connection troubleshooting.

## Test credentials

```
Email:    admin@eglobe.com
Password: admin123
```

Super Admin console: http://localhost:5080/superadmin/login.html

```
Email:    tarun@eglobe.com
Password: tarun123
```

## What's built

- **Tenant app**: auth, reviews (Google-only for now), analytics, settings,
  notifications, teams, businesses, tenant admin panel, AI reply templates,
  automation queue, branding, properties, review QR codes, channel status.
- **Super admin console**: dashboard, tenant CRUD (suspend/activate/
  impersonate/limits/modules), admin account management, audit log, global
  settings (with AES-256-GCM secret encryption), live Google Places search.
- **Not yet built**: per-OTA-channel management (Booking.com/Expedia/Agoda/
  TripAdvisor/Airbnb config + sync), Stripe billing, real AI generation via
  OpenAI/NVIDIA NIM — these depend on database tables and integrations that
  don't exist yet.
