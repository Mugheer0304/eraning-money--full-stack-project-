# CreatorPulse — Cross-Platform Creator Monetization Dashboard

Track how much money you earn — and how you're growing — across **YouTube, Facebook, Instagram, and Google AdSense**, all in one analytics-grade dashboard.

Earnings and metrics are pulled **only from the official platform APIs**, persisted forever, and exportable as CSV/PDF. A real-time support chat connects creators to site admins.

---

## Highlights

| Capability | What it does |
|---|---|
| **Platform integrations** | YouTube (Data + Analytics API), Meta (Facebook Pages + Instagram Business insights), Google AdSense (Management API) — pluggable adapter architecture |
| **Real earnings** | AdSense `EARNINGS`/`PAGE_RPM` and YouTube `estimatedRevenue` from official reports |
| **Persistent history** | Every sync appends immutable snapshots; earnings are upserted per day — history survives token expiry or API changes |
| **Records & reporting** | Searchable/filterable records view + branded CSV (UTF-8 BOM) and PDF exports |
| **Realtime admin chat** | Socket.IO chat widget for users, admin inbox, unread badges, read receipts |
| **Auth & roles** | Email verification, password reset, JWT + rotating refresh tokens, Admin vs Creator roles |
| **Security** | OAuth tokens encrypted at rest (AES-256-GCM), hashed opaque tokens, rate limiting (Redis-backed), audit log |
| **Ops** | Docker Compose (prod + dev), Caddy automatic HTTPS, healthchecks, cron daily sync |

## Tech stack

- **Frontend:** React 18 + Vite + Tailwind CSS + Recharts + Socket.IO client
- **Backend:** Node.js + Express 4 + TypeScript + Prisma + Socket.IO + node-cron
- **Data:** PostgreSQL 16 + Redis 7
- **Deploy:** Docker Compose + Caddy (auto-HTTPS)

## Repository layout

```
├── shared/          # Shared API contracts (types) used by both layers
├── server/          # Express API
│   ├── prisma/      # Schema + migrations
│   └── src/
│       ├── platforms/   # Adapters: youtube, meta (fb+ig), google (adsense)
│       ├── services/    # auth, sync, metrics, earnings, records, reports, chat, admin, oauth
│       ├── routes/      # REST endpoints
│       ├── middleware/  # auth, errors, validation, rate limiting
│       ├── socket/      # Socket.IO server
│       └── tests/       # Vitest unit tests
├── client/          # React SPA (Vite)
│   └── src/
│       ├── pages/       # dashboard, platforms, earnings, records, reports, settings, admin
│       ├── components/  # layout, stat cards, charts, chat widget
│       └── contexts/    # auth, socket, toasts
├── docker-compose.yml    # production stack
├── docker-compose.dev.yml# dev infra (postgres + redis)
└── Caddyfile             # reverse proxy + HTTPS
```

## Quick start (development)

Requirements: Node 18+, Docker.

```bash
# 1. Install dependencies
npm run setup

# 2. Configure environment
cp .env.example .env          # fill in secrets & OAuth credentials

# 3. Start Postgres + Redis
make infra                    # docker compose -f docker-compose.dev.yml up -d

# 4. Apply the database schema
make migrate

# 5. Run the app (two dev servers)
make dev
# client → http://localhost:5173   api → http://localhost:8080
```

Without OAuth credentials, you can still sign up and log in; the platform cards show as "Unavailable".

## Connecting platforms

1. Sign in and open **Platforms**.
2. Click **Connect** on a platform — you're taken to the provider's consent screen.
3. Approve the requested permissions. You return to the dashboard and the **first sync runs automatically**.

Platforms and their official APIs:

| Platform | API | Data pulled | Earnings? |
|---|---|---|---|
| YouTube | Data API v3 + Analytics API | subscribers, views, videos, watch time | **estimatedRevenue** (YPP) |
| Facebook | Graph API v21 | page followers, impressions, engagement | — |
| Instagram | Graph API v21 | followers, reach, impressions, engagement | — |
| AdSense | AdSense Management API v2 | daily earnings, clicks, page RPM, impressions | **real payouts** |

> **Earning sources are official API values only.** Meta does not expose payout data through the Graph API, so Facebook/Instagram contribute engagement metrics but no revenue line.

### OAuth app setup

- **Google** (one app covers YouTube + AdSense): create credentials at Google Cloud Console; authorized redirect URI `{APP_URL}/api/platforms/google/callback`; scopes `youtube.readonly`, `yt-analytics.readonly`, `adsense.readonly`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`.
- **Meta** (one app covers Facebook + Instagram): create an app at developers.facebook.com, add "Facebook Login for Business"; redirect URI `{APP_URL}/api/platforms/meta/callback`; permissions `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_manage_insights`. Set `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`.

## Production deployment (VPS)

```bash
# 1. On the server: clone the repo, create .env
cp .env.example .env
#    set APP_URL=https://your-domain.com, APP_DOMAIN=your-domain.com,
#    real secrets (openssl rand -hex 32), SMTP + OAuth credentials

# 2. Build & start everything (DB, Redis, API, client, Caddy)
make up                    # docker compose up -d --build

# 3. Watch it come up
docker compose ps          # all services healthy
docker compose logs -f server
```

Caddy automatically obtains and renews HTTPS certificates for `APP_DOMAIN` (ports 80/443 must be open). The API applies Prisma migrations on container boot and runs a daily sync via cron (`SYNC_CRON`).

First admin: set `ADMIN_EMAIL=you@example.com` in `.env` — that account is promoted to **Admin** on server startup.

## Environment variables

See `.env.example` for the full list with comments. Key ones:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` / `REDIS_URL` | Postgres / Redis connections (overridden inside compose) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | JWT signing secrets |
| `ENCRYPTION_KEY` | 32-byte hex key for AES-256-GCM token encryption |
| `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` | Google OAuth (YouTube + AdSense) |
| `META_APP_ID/SECRET/REDIRECT_URI` | Meta OAuth (Facebook + Instagram) |
| `SMTP_HOST/USER/PASS/MAIL_FROM` | Transactional email (blank = emails print to console) |
| `SYNC_CRON` | Cron expression for the daily sync (default `0 6 * * *`) |
| `ADMIN_EMAIL` | Bootstrap admin at startup |

## Scripts

| Command | What |
|---|---|
| `make dev` | Dev infra + API (:8080) + client (:5173) |
| `make migrate` | Run Prisma migrations (dev) |
| `make up` / `make down` / `make logs` | Manage the production stack |
| `npm run typecheck` | Typecheck server + client |
| `npm test` | Run unit tests (server + client) |
| `npm run build` | Production build of both layers |
| `make smoke` | E2E API smoke test (needs infra + migration + built server) |

## Production deployment

The app is **deployed and live** on a VPS with Docker Compose + Caddy (see [DEPLOYMENT.md](DEPLOYMENT.md) for the full runbook: current status, admin bootstrap, OAuth redirect URIs, HTTPS/domain switch, backups, updates and troubleshooting).

## Security notes

- OAuth tokens are AES-256-GCM encrypted at rest; refresh/verification tokens are stored hashed (SHA-256).
- Passwords hashed with bcrypt (10 rounds); refresh tokens rotate on every refresh and are revoked on logout/reset.
- Public endpoints are rate limited (Redis-backed with in-memory fallback); auth endpoints get tighter limits.
- Input validation via zod on every route; centralized error handling with a single API error contract.
- Admin-only routes check role; chat enforces owner-or-admin access; audit log records admin actions and logins.

## Extending to a new platform (e.g. TikTok)

1. Add a `PlatformKey` + label to `shared/types.ts` and `server/prisma/schema.prisma` (enum + migration).
2. Create `server/src/platforms/tiktok.adapter.ts` implementing `PlatformAdapter` (see `platforms/types.ts`).
3. Register it in `server/src/platforms/registry.ts`.
4. (Optional) Add OAuth helpers + scopes in the platform connect service.

No other code needs to change — metrics, earnings, records, reports, and the dashboard all consume the normalized adapter output.
