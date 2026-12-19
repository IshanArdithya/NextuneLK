# NextuneVPN Web

NextuneVPN Web is the management dashboard for NextuneVPN clients and services. It is built with a Next.js frontend and a [Laravel for Go](https://laravel.com/go) API backed by PostgreSQL, and manages clients on a 3x-ui (v3.12+) panel through its API token.

## Tech Stack

### Frontend
- **Framework:** Next.js 16 (App Router)
- **Library:** React 19
- **Styling:** Tailwind CSS, Framer Motion
- **UI Components:** Radix UI (Shadcn UI)
- **API calls:** axios against the same-origin `/api`

### Backend (`server/`)
- **Framework:** Laravel for Go (`go.laravel.com`), Go 1.27
- **Database:** PostgreSQL, with forward-only migrations in `server/database/migrations`
- **Auth:** session cookie + CSRF, bcrypt passwords, login throttling
- **Panel:** 3x-ui v3.12+ REST API with a Bearer API token; a background sync keeps customer links in step with the panel

---

## Local Development Setup

### 1. Clone the repository
```bash
git clone https://github.com/IshanArdithya/NextuneLK.git
cd NextuneLK
```

### 2. Setup the Backend
1. Install Go 1.27+ and have a PostgreSQL database.
2. `cd server` and copy `.env.example` to `.env`. Set `APP_ENV=local`, `APP_URL=http://localhost:3000`, `DATABASE_URL`, `XUI_WEB_URL` and `XUI_API_TOKEN`, and generate a key with `go run . key:generate`.
3. Create the tables and the first admin: `go run . migrate` then `go run . admin:create`.
4. Start the API on port 8001: `go run . serve` (or `air` for reload on save).
5. Run the tests: `go test ./...`.

### 3. Setup the Frontend
1. Navigate to the client folder: `cd client`
2. Install dependencies: `npm install`
3. Configure your `.env.local` file (see `client/.env.example`).
4. Start development server: `npm run dev`. It forwards `/api` to the Go server at `API_INTERNAL_URL` (default `http://localhost:8001`).

---

## Deployment & Infrastructure

The production environment is fully containerized using **Docker Compose** and features automated backups to **Cloudflare R2**.

For detailed instructions on server setup, CI/CD, and disaster recovery, please refer to the:
**[Deployment & Infrastructure Guide (DEPLOYMENT.md)](./DEPLOYMENT.md)**

