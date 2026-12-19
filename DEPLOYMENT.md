# NextuneVPN Web Production Infrastructure & Deployment Guide

This document is the complete reference for maintaining or deploying the NextuneVPN Web production stack.

## 1. System Architecture
- **Orchestration:** Docker Compose (Service-oriented)
- **Networking:** Private Bridge Network (`nextune_network`) - no public DB exposure.
- **Server User:** `deploy` (Dedicated non-root user with Docker permissions).
- **CI/CD:** GitHub Actions: Test → Build → Push to GHCR → Back up the database → Deploy via SSH → Health check, with automatic rollback (section 4).
- **Backups:** Automated every 12 hours to Cloudflare R2 (S3-compatible).

## 2. Server-Side Setup (New VPS)

### 2.1 Required Tools
SSH into the new VPS as root and run the following:
```bash
# Update and install Docker
sudo apt update
sudo apt install docker.io docker-compose-v2 -y

# Install Rclone (for Cloudflare R2 Backups)
curl https://rclone.org/install.sh | sudo bash
```

### 2.2 Create the Deploy User
If the `deploy` user does not exist, create it and assign necessary permissions:
```bash
sudo adduser deploy
sudo usermod -aG docker deploy
sudo usermod -aG sudo deploy
```
*Note: Always use the `deploy` user for application operations, never root.*

### 2.3 Folder Structure
All application files reside in the `deploy` user's home directory:
- `/home/deploy/nextunelk/docker-compose.yml` (Auto-synced by GitHub)
- `/home/deploy/nextunelk/deploy/deploy.sh` (Auto-synced by GitHub; runs each deploy)
- `/home/deploy/nextunelk/.deployed-tag` (Written by `deploy.sh`: the release that is live)
- `/home/deploy/nextunelk/.env.nextunelk.prod` (Manual setup required)
- `/home/deploy/nextunelk/backup.sh` (Manual setup required)

## 3. Configuration Files

### 3.1 Environment File (.env.nextunelk.prod)
Create this file at `/home/deploy/nextunelk/.env.nextunelk.prod`.

```bash
# --- API server (Laravel for Go) ---
APP_NAME=Nextune
APP_ENV=production
APP_URL=https://app.nextune.live
# Generate with: docker run --rm ghcr.io/<owner>/nextunelk/nextunelk-server ./app key:generate --show
APP_KEY=base64:...
SERVER_PORT=8001
SESSION_DRIVER=database
CACHE_STORE=database
# Optional: comma-separated proxy IPs/CIDRs. Defaults to private networks.
TRUSTED_PROXIES=

# --- Database (Docker Internal) ---
POSTGRES_USER=admin_db_user
POSTGRES_PASSWORD=secure_db_password
POSTGRES_DB=nextunedb

# --- Database (App Connection) ---
DATABASE_URL=postgres://admin_db_user:secure_db_password@db:5432/nextunedb?sslmode=disable

# --- Admin Setup (Initial Seed) ---
DEFAULT_ADMIN_EMAIL=admin@domain.com
DEFAULT_ADMIN_PASSWORD=admin_password

# --- XUI Panel (3x-ui v3.12+; token from Settings → Security → API Tokens) ---
XUI_WEB_URL=https://xui-url.com:2002/path
XUI_API_TOKEN=api_token_from_panel_settings
XUI_TIMEOUT=15
SYNC_INTERVAL_SECONDS=300
# The public usage page finds a client by its private link (subscription ID);
# set to false to stop it also accepting the client's panel email.
USAGE_NAME_LOOKUP=true

# --- Cloudflare R2 Backups ---
R2_ACCESS_KEY_ID=access_key
R2_SECRET_ACCESS_KEY=secret_key
R2_ACCOUNT_ID=account_id
R2_BUCKET_NAME=nextunelk-backups
```

### 3.2 Moving from the Node backend

The Go server starts from the old env file as it is: it reads `FRONTEND_URL` as `APP_URL`, `PORT` as `SERVER_PORT`, derives `APP_KEY` from `BETTER_AUTH_SECRET`, and drops Prisma's `?schema=public` from `DATABASE_URL`. Switch to the new names above when convenient.

On its first start the container runs `./app migrate --force`, which:
- converts the Prisma enum columns to text with check constraints, keeping every row,
- copies the better-auth admins into the new `users` table. Their old passwords keep working and are re-hashed with bcrypt on first sign-in,
- adds the `sessions` and `cache` tables,
- adds the `client_links` table (one row per panel client, keyed by the panel's record ID) and `payments.client_link_id` / `payments.client_email`. The old `services` table and its rows are left untouched.

The first panel sync after the deploy (the server runs one at start-up) copies each old `services` customer onto the new link of its client, matching by credential and then by name, and ties each payment of a customer with a single client to that client. It runs once, and only adds: nothing is deleted, and `services` stays as it was. Afterwards the Clients page lists anything it couldn't decide (a client that had several customers, or a customer whose client is gone) for you to link by hand.

To preview it before deploying, run the new image against a throwaway copy of the database. The dry run only reads the panel; it changes nothing there or in the copy's source:

```bash
cd ~/nextunelk
RELEASE=sha-1a2b3c4   # the release about to be deployed
IMAGE=ghcr.io/ishanardithya/nextunelk/nextunelk-server:$RELEASE
# 1. Copy the live database into links_preview.
docker exec nextunelk-db sh -c 'createdb -U "$POSTGRES_USER" links_preview && pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | psql -q -U "$POSTGRES_USER" links_preview'
# 2. Migrate the copy and preview the link copy on it. `docker run --env-file`
#    keeps quotes around values, where Compose removes them, so strip them first.
ENVF="$(mktemp)"; chmod 600 "$ENVF"
sed -E "s/^([A-Za-z_][A-Za-z0-9_]*)=\"(.*)\"[[:space:]]*$/\1=\2/; s/^([A-Za-z_][A-Za-z0-9_]*)='(.*)'[[:space:]]*$/\1=\2/" .env.nextunelk.prod >"$ENVF"
PREVIEW_URL="$(grep '^DATABASE_URL=' "$ENVF" | cut -d= -f2- | sed -E 's#/[^/?]+(\?|$)#/links_preview\1#')"
docker run --rm --network nextunelk_nextune_network --env-file "$ENVF" -e DATABASE_URL="$PREVIEW_URL" -e SYNC_INTERVAL_SECONDS=0 \
  "$IMAGE" sh -c './app migrate --force && ./app links:copy --dry-run'
# 3. Drop the copy.
docker exec nextunelk-db sh -c 'dropdb -U "$POSTGRES_USER" links_preview'; rm -f "$ENVF"
```

After the deploy, `./app links:copy --dry-run` (inside the server container) shows the same report again, and `links:copy --force` fills in customers on links that still have none; it never replaces one that is set.

The old `user`, `account`, `session` and `verification` tables are left in place. Drop them once you have signed in on the new version.

Everyone is signed out by the switch (sessions aren't carried over). Take a backup (section 6) before the first deploy.

### 3.3 Routing

The host's reverse proxy must send `/api/*` to the server container (port 8001) and everything else to the client (port 3006), keeping the original `Host` header. The dashboard and API share one origin, so the session cookie stays first-party.

Both ports listen on `127.0.0.1` only, so the reverse proxy is the one way in. The proxy must set `X-Forwarded-For` to the visitor's address: the API trusts that header from private addresses and counts its rate limits by it.

### 3.4 Rate limits and abuse protection

Two layers protect the VPS. The API's own limits always apply; the edge limits stop floods before they reach the containers.

**In the API** (counted per visitor address, or per admin once signed in; over the limit answers `429` with `Retry-After`):

| What | Limit | Why |
|---|---|---|
| Every `/api` request from a visitor | 300 a minute | A ceiling for anything not listed below. |
| Every dashboard request from an admin | 600 a minute | The same, for the admin. |
| Usage lookup (`/api/external/getUsage/…`) | 30 a minute, 300 an hour | Each one calls the 3x-ui panel. |
| Wrong usernames or links on the usage page | 10 per 10 minutes, then lookups stop for that address | Nobody can guess their way through the clients. |
| Connection test (`/api/ping`) | 63 a minute, 630 an hour | One test is 21 requests: 3 tests a minute, 30 an hour. The page also waits 30 seconds between tests and only re-tests on a refresh after 2 minutes, so a real visitor never meets the limit. |
| Setup guides | 120 a minute | |
| Admin sign-in | 5 failed attempts a minute per email and address | |

**At the edge** (the VPS's reverse proxy; nginx shown). Inside the `http` block:

```nginx
limit_req_zone  $binary_remote_addr zone=nl_api:10m  rate=10r/s;
limit_req_zone  $binary_remote_addr zone=nl_site:10m rate=20r/s;
limit_conn_zone $binary_remote_addr zone=nl_conn:10m;
```

In the site's `server` block:

```nginx
limit_conn nl_conn 30;
limit_req_status 429;
limit_conn_status 429;
client_max_body_size 3m;          # guide screenshots (2 MB at most) are the largest uploads
client_body_timeout   10s;        # slow-sending clients are cut off
client_header_timeout 10s;
keepalive_timeout     30s;
send_timeout          15s;

location /api/ {
    limit_req zone=nl_api burst=40 nodelay;   # a connection test sends 21 quickly
    proxy_pass http://127.0.0.1:8001;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location / {
    limit_req zone=nl_site burst=60 nodelay;
    proxy_pass http://127.0.0.1:3006;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Also on the VPS:

- **Firewall:** allow only SSH (2222), 80 and 443 from anywhere (`ufw default deny incoming`). Keep the 3x-ui panel's own port reachable only from your own address, or over an SSH tunnel, and leave the VPN's inbound ports open.
- **Cloudflare, if the site goes through its proxy:** turn on Bot Fight Mode and a rate-limiting rule for `/api/*`, and make nginx read the real visitor address (`real_ip_header CF-Connecting-IP;` with Cloudflare's address ranges in `set_real_ip_from`; on the VPS, `include snippets/cloudflare-realip.conf;`). Otherwise every visitor looks like a Cloudflare address and shares one limit.

**The connection test's own address.** Behind Cloudflare a test through the site measures the detour through Cloudflare's nearest edge (Mumbai, for Sri Lanka): about 120 to 150 ms where the VPS itself is 50. So the usage page tests against `ping.nextune.live`, a **DNS only** (grey cloud) A record to the VPS, the same route the VPN takes. The client reads it at build time from the `NEXT_PUBLIC_PING_URL` repository variable (`https://ping.nextune.live:2053`; port 443 on the VPS is the VPN's). If it can't be reached from a visitor's network, the page tests through the site instead. nginx answers only `/api/ping` there, and lets the site's pages read the reply:

```nginx
# http block (conf.d/nextunelk-limits.conf)
map $http_origin $nl_ping_cors {
    default "";
    "https://web.nextune.live"      $http_origin;
    "https://web.nextune.live:2053" $http_origin;
}

server {
    listen 2053 ssl;
    listen [::]:2053 ssl;
    server_name ping.nextune.live;
    ssl_certificate     /root/cert/nextune.live/fullchain.pem;   # *.nextune.live
    ssl_certificate_key /root/cert/nextune.live/privkey.pem;

    limit_conn nl_conn 30;
    limit_req_status 429;
    limit_conn_status 429;
    add_header Access-Control-Allow-Origin $nl_ping_cors always;
    add_header Access-Control-Expose-Headers "Retry-After" always;
    add_header Vary "Origin" always;

    location = /api/ping {
        limit_req zone=nl_api burst=40 nodelay;
        proxy_pass http://127.0.0.1:8001;
        proxy_http_version 1.1;
        proxy_set_header Host web.nextune.live;   # the API answers only its own host
        # The API sends its own Access-Control-Allow-Origin: *; two copies make
        # browsers refuse the reply, so only nginx's (the site's origin) is kept.
        proxy_hide_header Access-Control-Allow-Origin;
        proxy_hide_header Access-Control-Expose-Headers;
        proxy_hide_header Vary;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }

    location / {
        return 404;
    }
}
```

### 3.5 Setup guides

The setup guides (devices, apps, downloads, steps, screenshots and common problems) live in the database and are edited under **Setup guides** in the admin. The first `migrate` after this release creates their tables and fills them with the guides the site had before.

The client container fetches them from `API_INTERNAL_URL` (`http://server:8001`) and keeps them in Next's cache for up to a day. Saving in the admin clears that cache at once, so changes show straight away; if the API is briefly down, visitors still get the cached guides. Uploaded logos and screenshots are stored in the database, so they are covered by the normal database backup.

## 4. CI/CD

### 4.1 What runs when

| Workflow | Runs on | Does |
| :--- | :--- | :--- |
| `CI` (`.github/workflows/ci.yml`) | every pull request, every push to `dev` | Server: `gofmt` check, `go vet`, `go test` against a throwaway PostgreSQL. Client: `npm ci`, type check, ESLint, `next build`, then the Playwright tests against that build (all API calls mocked, so no panel or database is touched). Pull requests also check that both Docker images build. |
| `Prod` (`.github/workflows/prod.yml`) | every push to `main`, or by hand | Runs CI first and stops if it fails. Builds both images (with a layer cache) and pushes them as `sha-<commit>` and `latest`. Then deploys that exact `sha-<commit>` release with `deploy/deploy.sh`. |

Only one deploy runs at a time; a second push waits for the first to finish.

### 4.2 What a deploy does on the VPS (`deploy/deploy.sh`)

1. Backs up the database to `~/backups/pre-deploy_<release>_<time>.sql.gz` (the server migrates on start, so every deploy has a restore point). It keeps the ten newest. If the backup fails, nothing is deployed.
2. Pulls the new images and starts them (`IMAGE_TAG=<release> docker compose up -d`).
3. Waits up to three minutes for both containers to report healthy (the server's `/up`, the client's `/usage`).
4. Healthy: writes the release to `.deployed-tag` and removes unused images. Not healthy: prints the logs, starts the previous release again and marks the run as failed.

Database migrations only move forward. Rolling the images back does not undo a migration; if a release changed the database and must be undone, restore the pre-deploy backup (section 7, Step 3) after rolling back.

### 4.3 Going back to an earlier release

In GitHub: **Actions → Prod → Run workflow**, and set **release** to the tag to go back to (for example `sha-1a2b3c4`; every run's summary shows its release). It skips the tests and the build and deploys that release with the same backup and health checks.

On the VPS by hand, the same thing: `cd ~/nextunelk && IMAGE_TAG=sha-1a2b3c4 bash deploy/deploy.sh` (log in to `ghcr.io` first if the images are private).

### 4.4 Secrets and settings

Configure in GitHub Repository Settings → Secrets and Variables → Actions:

| Secret Name | Description |
| :--- | :--- |
| `VPS_HOST` | Target server IP address |
| `VPS_USER` | `deploy` |
| `VPS_SSH_KEY` | Private SSH key for the deploy user |
| `VPS_SSH_PASSPHRASE` | The passphrase of that key |
| `NEXT_PUBLIC_API_BASE_URL` | Don't set it: the site calls the API on whichever address the page was opened on (443 or 2053), and a fixed one breaks the other |
| `NEXT_PUBLIC_ADMIN_URI_PATH` | Secret admin URI path |

SSH goes to port 2222.

Repository **variable** (not a secret) `NEXT_PUBLIC_PING_URL`: `https://ping.nextune.live:2053`, the connection test's direct address (section 3.4). Left unset, the test runs through the site.

Optional: a repository **variable** (not a secret) `PUBLIC_URL`, for example `https://web.nextune.live`. When set, each deploy also checks `/api/health` and `/usage` through the public address, so a broken reverse proxy fails the run too.

The deploy job uses a GitHub environment named `production`. GitHub creates it on the first run; add required reviewers to it (Settings → Environments) if a person should approve each deploy.

`NEXT_PUBLIC_BETTER_AUTH_URL` is no longer used and can be deleted.

## 5. Database Management

### Command Line Access
```bash
docker exec -it nextunelk-db psql -U admin_db_user -d nextunedb
```

### Remote GUI Access (SSH Tunnel)
Connect via DBeaver/TablePlus using an SSH tunnel:
- **Host:** `localhost`
- **Port:** `5432`
- **SSH Host:** VPS IP
- **SSH User:** `deploy`

## 6. Automated Backups

### 6.1 Setup `backup.sh`
1. Create `/home/deploy/nextunelk/backup.sh` and paste the following:

```bash
#!/bin/bash
# Load environment variables
source /home/deploy/nextunelk/.env.nextunelk.prod

BACKUP_DIR="/home/deploy/backups"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
FILENAME="nextunelk_db_$TIMESTAMP.sql.gz"
mkdir -p $BACKUP_DIR

# Dump and compress the database
docker exec nextunelk-db pg_dump -U $POSTGRES_USER $POSTGRES_DB | gzip > $BACKUP_DIR/$FILENAME

# Upload to Cloudflare R2 via rclone
export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export RCLONE_CONFIG_R2_ENDPOINT="https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
export RCLONE_CONFIG_R2_ACL=private

rclone copy $BACKUP_DIR/$FILENAME r2:$R2_BUCKET_NAME/ --s3-no-check-bucket

# Clean up local files older than 7 days
find $BACKUP_DIR -type f -mtime +7 -name "*.sql.gz" -delete
```

2. Ensure the script is executable: `chmod +x backup.sh`.
3. Schedule via crontab (`crontab -e`):
   `0 */12 * * * /bin/bash /home/deploy/nextunelk/backup.sh >> /home/deploy/nextunelk/backup.log 2>&1`

## 7. Disaster Recovery (Restore)

### Step 1: Download Backup
```bash
rclone copy r2:nextunelk-backups/latest_backup.sql.gz ~/restore/ --s3-no-check-bucket
```

### Step 2: Initialize Database
```bash
docker compose up -d
```

### Step 3: Import Data
```bash
zcat ~/restore/backup_file.sql.gz | docker exec -i nextunelk-db psql -U admin_db_user -d nextunedb
```

## 8. Quick Redeployment Checklist
1. Provision VPS and create `deploy` user.
2. Install Docker and Rclone.
3. Update GitHub Actions secrets with the new IP/Key.
4. Manually place `.env.nextunelk.prod` and `backup.sh` in `~/nextunelk/`.
5. Trigger GitHub deployment (Actions → Prod → Run workflow).
6. Verify status with `docker compose ps`.
7. Restore data from Cloudflare R2 if necessary.
