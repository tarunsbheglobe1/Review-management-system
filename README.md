# eGlobe Review Management System

Review management platform built with a static HTML/CSS/JavaScript frontend, an Express.js API, and Microsoft SQL Server 2022.

## Project structure

```
backend/          Express.js and TypeScript API
frontend-static/  Static HTML, CSS, and vanilla JavaScript frontend
database/         SQL Server schema, migrations, indexes, and seed data
```

## Prerequisites

- Node.js 18 or later
- Microsoft SQL Server 2022
- Redis 7 (required for background queues)

## Setup

1. Create the `eglobe_reviews` database in SQL Server 2022.
2. Run the SQL scripts in `database/mssql/` in this order: `001_schema.sql`, `002_indexes_views.sql`, then `003_seed.sql` if you want sample data.
3. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, and any service credentials.
4. Install dependencies and generate the Prisma client:

```bash
cd backend
npm install
npx prisma generate
```

5. In separate terminals, start the API and the static frontend:

```bash
cd backend
npm run dev
```

```bash
cd frontend-static
npm install
npm start
```

Open http://localhost:8081/login.html. The API runs at http://localhost:4000/api.

The static frontend derives the API address from the browser host and uses port `4000`; see `frontend-static/js/core/config.js`.

## Test credentials

```
Email:    admin@eglobe.com
Password: admin123
```

Super Admin: http://localhost:8081/superadmin/login.html

```
Email:    tarun@eglobe.com
Password: tarun123
```

## API documentation

With the API running, Swagger is available at http://localhost:4000/api/docs.
