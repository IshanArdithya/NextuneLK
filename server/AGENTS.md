# Nextune API (Laravel for Go)

The JSON API behind the Nextune dashboard (`../client`, Next.js). It has no
frontend of its own. It stores customers, payments and plan presets in
PostgreSQL, and manages clients on a 3x-ui v3.12+ panel through its REST API
with a Bearer token.

## Project Layout

- `bootstrap/app.go` — Application options: routes, middleware (session auth, trusted proxies), JSON error rendering for `/api`, migrations, commands, the panel sync tick, and services. `bootstrap/legacy_env.go` maps the old Node env names.
- `routes/web.go` — The dashboard API under `/api/auth` and `/api/admin` (session + CSRF). `routes/api.go` — public, stateless endpoints (`/api/health`, `/api/external/getUsage/{key}` (subscription ID, or email unless `USAGE_NAME_LOOKUP=false`), `/api/guides` and its images).
- `handlers/` — One package per resource; they validate input and reply with `app/reply`'s `{success, msg, obj}` envelope.
- `actions/` — The domain logic: clients on the panel, the client links sync (`panel.go`: one link per panel client, keyed by its record ID), the one-off copy of the old `services` links (`legacylinks.go`), customers, payments, usage, setup guides (`guides.go`).
- `xui/` — The 3x-ui API client and its types.
- `accounts/` — Login (including old better-auth scrypt hashes, re-hashed on sign-in) and the setup-required middleware.
- `models/` — Database models. `links.go` holds the client links; `billing.go` keeps the old `Service` model only for the legacy copy (nothing else reads or writes `services`). `guides.go` holds the setup guides (devices, apps, uploaded images) and the `settings` key/value rows.
- `services/` — The panel client, sync clock, the usage page's name-lookup switch and the in-memory public guides cache (`ForgetGuides` middleware drops it on admin writes), via `services.From(ctx)`.
- `rules/` — Validation rules shared by several forms (slugs, site URLs).
- `commands/` — `admin:create`, `xui:sync`, `links:copy [--dry-run] [--force]`, and the sync tick.
- `database/migrations/` — Forward-only migrations. The billing migration also converts the old Prisma schema in place; the guide tables migration seeds the guides from the embedded `setup_guides.json`; the client links migrations add `client_links` (with each client's subscription ID and a SHA-256 of its credential, so a sync can tell a rename from a new client given a reused record ID) and the payment columns, leaving `services` as it is.
- `tests/feature/` — HTTP feature tests against a fake panel (`tests/panel.go`, with stable record IDs and subscription ID lookups).

## Commands

- Run tests: `go test ./...` (needs PostgreSQL at `DATABASE_URL`; tests use their own copies of the database)
- Run app commands: `go run . <command>` (e.g. `go run . route:list`, `go run . migrate`, `go run . xui:sync`)
- Serve: `go run . serve` (port from `SERVER_PORT`)
- Vet Go: `go vet ./...`
- Format Go: `gofmt -w .`

## Conventions

- Check the installed framework docs first. Never guess Laravel for Go APIs from Laravel PHP or other Go frameworks—use the `writing-laravel-go-apps` skill to locate and read the exact Markdown docs for the installed `go.laravel.com` version.
- Check sibling files before adding new code and match the application's existing patterns. Be disciplined about creating new folders—organize cleanly by domain, keep a model's authorization policy alongside the model (or in `policies/` if the project uses one), and group small sets of events or listeners together rather than splitting every type into its own file.
- Keep handlers lean and resource-oriented, using standard CRUD actions (`Index`, `Show`, `Create`, `Store`, `Edit`, `Update`, `Destroy`). When an operation doesn't fit those verbs, create a focused sub-resource handler package rather than adding custom verb functions to an existing resource.
- Write expressive, direct, idiomatic Go. Favor clear domain names, short cohesive functions, and shallow structure over layers of indirection (no speculative repositories or abstract wrappers). Use comments sparingly—only for a non-obvious *why*, never to narrate what the code does.
- Keep tests straightforward and focused on app behavior. Write HTTP feature tests (`client.GetJSON`, `client.PostJSON`, etc.) with the fake panel from `tests.FakePanel`, and test jobs, listeners, and scheduled logic directly in their own test files. Verify changes with real tests rather than throwaway scripts, and do not test framework behavior itself.

## Skills

Load the relevant skill under `.agents/skills/` when working on these areas:

- `writing-laravel-go-apps` — Locating version-matched framework docs, application structure, resource handlers, action functions, and Go style.
- `database-and-models` — Models, queries, relationships, forward-only migrations, schema builder, and factories.
- `validation-and-input` — Typed request bodies (`r.Validate`), query structs (`r.Query`), `validation.For` rules, and custom rules.
- `auth-and-authorization` — Session/request authentication, `models.CurrentUser`, `auth.Ability` policies, and permission checks.
- `queues-and-workflows` — Queued jobs, durable workflows, events, listeners, and scheduled tasks.
- `testing-laravel-go-apps` — Writing feature tests, database/factory/seeder setup, faking subsystems, and testing jobs and scheduled code directly.
- `upgrading-laravel-go` — Upgrading `go.laravel.com` to the latest release and applying applicable changes from the bundled `docs/upgrade.md`.
