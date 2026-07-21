# Local Setup

This covers the current stack: **ASP.NET Core 8** (`backend-dotnet/`) serving
**`frontend-static/`** directly, backed by **SQL Server 2022** via EF Core.
The legacy Node/Express `backend/` and the SQL scripts under `database/` are
no longer used — ignore them.

## 1. Clone the repository

```bash
git clone git@github.com:tarunsbheglobe1/Review-management-system.git
cd Review-management-system
```

(No SSH key set up yet? Use the HTTPS URL instead:
`https://github.com/tarunsbheglobe1/Review-management-system.git`)

## 2. Install prerequisites

- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)
- Microsoft SQL Server 2022 (Developer/Express edition is fine), running
  locally or reachable over the network
- The `dotnet-ef` global tool, if not already installed:
  ```bash
  dotnet tool install --global dotnet-ef
  ```

## 3. Configure local secrets

`backend-dotnet/ReviewManagement.Api/appsettings.json` only holds placeholder
values (it's committed to git). Real secrets go in a local, gitignored
`appsettings.Development.json`:

```bash
cd backend-dotnet/ReviewManagement.Api
cp appsettings.Development.json.example appsettings.Development.json
```

Edit `appsettings.Development.json` and set:

```json
{
  "Jwt": {
    "Secret": "some long random string",
    "SuperAdminSecret": "a different long random string"
  },
  "Encryption": {
    "Key": "any 32-character random string"
  }
}
```

`Jwt:Secret` signs tenant-user tokens; `Jwt:SuperAdminSecret` signs the
separate super-admin console tokens — keep them different. `Encryption:Key`
is used for AES-256-GCM encryption of stored OTA credentials in the super
admin's global settings.

## 4. Configure the database connection

The default connection string lives in `appsettings.json`:

```json
"ConnectionStrings": {
  "Default": "Server=localhost;Database=eglobe_reviews;Trusted_Connection=True;TrustServerCertificate=True;Encrypt=True"
}
```

This uses **Windows Integrated Authentication** — works if your SQL Server
instance accepts it (common for a local Developer Edition install where
TCP/SQL-auth may be disabled by default). If your SQL Server instead expects
`sa`/password over TCP, override it in your local
`appsettings.Development.json`:

```json
"ConnectionStrings": {
  "Default": "Server=localhost,1433;Database=eglobe_reviews;User Id=sa;Password=YOUR_PASSWORD;TrustServerCertificate=True;Encrypt=True"
}
```

**If the target database already has tables from an old/different schema**
(e.g. a stale single-tenant schema), EF Core's migration will fail on name
collisions. Either point `Database=` at a fresh database name, or drop and
recreate the existing one — back up first if it has data you care about.

## 5. Create the schema

From `backend-dotnet/ReviewManagement.Api`:

```bash
dotnet ef database update
```

This creates every table the app needs. On first run in the Development
environment, the app also auto-seeds a super admin and a demo tenant +
owner user (see `Services/DbSeeder.cs`) — safe to run repeatedly, it only
seeds if those rows don't already exist.

## 6. Run

```bash
dotnet run --urls http://localhost:5080
```

This single process serves both `/api/*` and the static frontend — there's
nothing else to start.

## 7. Verify

- Health check: http://localhost:5080/api/health
- Frontend: http://localhost:5080/login.html
- Super admin console: http://localhost:5080/superadmin/login.html

Test credentials:

```
Tenant:      admin@eglobe.com / admin123
Super Admin: tarun@eglobe.com / tarun123
```

## Changing the port

Pass a different `--urls` value to `dotnet run`, or drop the flag to use
the ASP.NET Core default (`http://localhost:5000`). The frontend
(`frontend-static/js/core/config.js`) derives its API base URL from
`location.origin`, so no other config changes are needed — same-origin
serving means whatever port the app runs on, the frontend calls it
automatically.

## Adding a new EF Core migration

After changing an entity in `backend-dotnet/ReviewManagement.Api/Entities/`:

```bash
cd backend-dotnet/ReviewManagement.Api
dotnet ef migrations add <DescriptiveName>
dotnet ef database update
```
