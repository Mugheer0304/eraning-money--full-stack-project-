# Production Deployment — CreatorPulse (live VPS)

> **Status: LIVE** — deployed with Docker Compose + Caddy on an AWS EC2 (Ubuntu) instance.
> **URL:** http://13.60.253.170 (HTTP for now; HTTPS one-liner below once a domain exists).

---

## 1. What is running

| Service | Container | Purpose |
|---|---|---|
| `db` | postgres:16-alpine | PostgreSQL (persistent volume `pgdata`) |
| `redis` | redis:7-alpine | Cache, OAuth state, rate limiting (volume `redisdata`) |
| `server` | node:22-slim | Express API + Socket.IO + cron sync, `:8080` (internal) |
| `client` | nginx:1.27-alpine | Built SPA, proxies `/api` + `/socket.io` to `server` |
| `caddy` | caddy:2-alpine | Public reverse proxy: `:80` (and `:443` when HTTPS is enabled) |

All five run under the compose project `creator-dashboard` in `~/creator-dashboard` on the server.

```bash
# From your machine
ssh -i "shaheer IAM-user/ubuntu-pem-keypair.pem" ubuntu@ec2-13-60-253-170.eu-north-1.compute.amazonaws.com
cd ~/creator-dashboard
sudo docker compose ps          # status of all services
sudo docker compose logs -f server   # API logs
```

## 2. First steps after signup

- **Register** at http://13.60.253.170/register (any user can register).
- **Make your first admin:** add your email to `~/creator-dashboard/.env`:

  ```bash
  cd ~/creator-dashboard
  echo "ADMIN_EMAIL=you@example.com" >> .env
  sudo docker compose up -d --build server   # bootstrap promotes the account at startup
  ```

- **Email (SMTP):** verification/reset emails currently print to the server console (no SMTP configured):
  `sudo docker compose logs server | grep "\[dev mail\]"`. Set `SMTP_HOST/USER/PASS/MAIL_FROM` in `.env` to send real emails, then `sudo docker compose up -d server`.

## 3. Connecting platforms (OAuth)

The dashboard pulls data only through official APIs. Create the OAuth apps and put the credentials in `.env`:

| Platform | Console | Redirect URI | Scopes/permissions |
|---|---|---|---|
| Google (YouTube + AdSense in one app) | console.cloud.google.com → APIs & Services → Credentials | `http://13.60.253.170/api/platforms/google/callback` | `youtube.readonly`, `yt-analytics.readonly`, `adsense.readonly` |
| Meta (Facebook + Instagram in one app) | developers.facebook.com → Facebook Login for Business | `http://13.60.253.170/api/platforms/meta/callback` | `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_manage_insights` |

Fill `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` and `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI` in `.env`, then:

```bash
cd ~/creator-dashboard && sudo docker compose up -d server
```

> ⚠️ If you later switch to HTTPS, update the redirect URIs to `https://your-domain.com/...` in both the `.env` **and** the Google/Meta consoles.

## 4. Going HTTPS with a domain (recommended next step)

Caddy auto-provisions Let's Encrypt certificates — no certbot needed.

1. **DNS:** create an `A` record for `your-domain.com` (and `www`) → `13.60.253.170`.
2. **Edit `~/creator-dashboard/.env`:**

   ```bash
   sed -i 's|APP_URL=http://13.60.253.170|APP_URL=https://your-domain.com|' .env
   sed -i 's|APP_DOMAIN=13.60.253.170|APP_DOMAIN=your-domain.com|' .env
   ```

3. **Edit `~/creator-dashboard/Caddyfile`:** remove the `http://` prefix on the first line (so it reads `your-domain.com { … }`) — Caddy then serves `:443` with automatic certs and redirects `:80 → :443`.
4. **Apply:**

   ```bash
   cd ~/creator-dashboard
   sudo docker compose up -d server   # picks up new APP_URL/CORS
   sudo docker compose restart caddy
   ```

Ports 80 and 443 are already open in both the EC2 security group and ufw.

## 5. Backups

The database is the only state you must back up (tokens, history, users). Redis is disposable cache.

```bash
# One-off backup
sudo docker compose exec -T db pg_dump -U creator -d creator_dash | gzip > ~/backups/creator_$(date +%F).sql.gz

# Optional: nightly cron
sudo crontab -e
# 0 3 * * * cd /home/ubuntu/creator-dashboard && docker compose exec -T db pg_dump -U creator -d creator_dash | gzip > /home/ubuntu/backups/creator_$(date +\%F).sql.gz
```

Restore:

```bash
gunzip -c creator_2026-08-09.sql.gz | sudo docker compose exec -T db psql -U creator -d creator_dash
```

## 6. Updating the app

```bash
# 1. Push new code to the server (from your machine):
scp -i "shaheer IAM-user/ubuntu-pem-keypair.pem" <new-file> ubuntu@…:~/creator-dashboard/<path>

# 2. Rebuild & restart (server applies prisma migrations on boot):
cd ~/creator-dashboard && sudo docker compose up -d --build
```

## 7. Troubleshooting

| Symptom | Check |
|---|---|
| API unhealthy | `sudo docker compose logs server` — look for migration/OpenSSL errors |
| Site not reachable | EC2 security group inbound 80/443 from `0.0.0.0/0` **and** `sudo ufw status` |
| Sync/earnings empty | OAuth not configured (server logs say "OAuth not configured") |
| Realtime chat offline | Browser console; check `sudo docker compose logs caddy` for `/socket.io` proxying |

## 8. Security notes

- Secrets live only in `~/creator-dashboard/.env` (never committed). Rotate with `openssl rand -hex 32`.
- OAuth tokens are AES-256-GCM encrypted at rest; DB is only reachable inside the compose network.
- Host firewall (ufw) allows only 22/80/443; SSH is key-based.
- Keep the OS patched: `sudo apt update && sudo apt upgrade -y`.
