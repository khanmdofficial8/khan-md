# KHAN MD BOT — Deployment, Local Mode & Backup Guide

## 1. Local Development (Unchanged)
Run locally on Windows or Linux with your existing `.env`:
- Windows: double-click `start.bat` or run `node index.js`
- Linux/macOS: `npm start`
- Local Portal: `http://localhost:3000`
- Admin APIs (`/api/restart`, `/api/reload`, `/api/settings/*`) automatically allow `127.0.0.1` when `ADMIN_API_TOKEN` is unset.

## 2. Production Hosting Architecture
Baileys maintains persistent WebSocket connections and cannot run on serverless functions (Vercel/Cloudflare Workers).
- **Backend (Persistent Node.js):** Deploy on an always-on VPS/VM (e.g., Oracle Cloud Always Free ARM VM, Hetzner, DigitalOcean, or Docker host) with persistent disk mounted to `./auth`, `./auth_sessions`, and `./data`.
- **Frontend (Optional Static Hosting):** `src/web/public/index.html` can be served directly by Express OR deployed to Cloudflare Pages with `window.KHAN_API_BASE = "https://your-backend-domain.com"` and `CORS_ORIGINS="https://your-site.pages.dev"` set on the backend.

## 3. Required Production Environment Variables
```env
ADMIN_API_TOKEN="<strong-random-64-char-hex>"
HOSTING_API_SECRET="<your-cloudflare-worker-secret>"
USER_SESSIONS_DIR="/data/auth_sessions"
MAX_USER_SESSIONS=150
PUBLIC_PAIRING_ENABLED="true"
WEB_PAIR_RATE_LIMIT=10
CORS_ORIGINS="https://your-frontend-domain.com"
```

## 4. Health Monitoring
- `GET /api/health` returns `{ ok, status, uptimeSeconds, memoryMB, sessions: { active, max } }`.

## 5. Backup & Restore
1. **Backup:** Copy `data/database.json` (and `data/database.backup.json`), `auth/`, and `auth_sessions/` while writes are idle or via snapshot.
2. **Restore:** Stop the worker (`pm2 stop khan-md-worker-1`), restore `data/database.json`, `auth/`, and `auth_sessions/`, then start (`pm2 start ecosystem.config.js`). Active paired sessions resume automatically via `sessionManager.startAll()`.
