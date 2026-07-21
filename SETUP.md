# Local Setup

## 1. Configure SQL Server 2022

Create a database named `eglobe_reviews`. Run the scripts in `database/mssql/` in this order:

1. `001_schema.sql`
2. `002_indexes_views.sql`
3. `003_seed.sql` (optional sample data)

## 2. Configure the API

Copy `backend/.env.example` to `backend/.env`, then configure at minimum:

```dotenv
PORT=4000
DATABASE_URL="sqlserver://localhost:1433;database=eglobe_reviews;user=sa;password=YOUR_PASSWORD;encrypt=true;trustServerCertificate=true"
JWT_SECRET=replace_with_a_secure_secret
ENCRYPTION_KEY=replace_with_a_32_character_key
REDIS_URL=redis://localhost:6379
FRONTEND_URL=http://localhost:8081
```

Install and start the API:

```bash
cd backend
npm install
npx prisma generate
npm run dev
```

## 3. Start the static frontend

```bash
cd frontend-static
npm install
npm start
```

Browse to http://localhost:8081/login.html.

## 4. Verify

- API health: http://localhost:4000/api/health
- API docs: http://localhost:4000/api/docs
- Static frontend: http://localhost:8081

The static frontend calls the API on port `4000`. For a different host or port, update `frontend-static/js/core/config.js` and set the matching `FRONTEND_URL` in `backend/.env`.
