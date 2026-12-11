# KHAN MD — Cloudflare Workers Custom Domain System
### POWERED BY MOAZZAM

This directory contains the edge worker implementation for KHAN MD's `.changedomain` system, operating on the **Cloudflare Workers Free Plan**.

---

## 🌟 Key Features

1. **Free Infrastructure:** Operates on Cloudflare's free `*.workers.dev` tier (100,000 requests/day free) and custom domains.
2. **Automatic SSL/TLS:** Universal SSL certificates automatically provisioned and managed by Cloudflare.
3. **Dual Routing Modes:**
   - **Redirect Mode:** Fast HTTP 301/302 edge redirect preserving all query parameters (`?ref=...`).
   - **Reverse Proxy Mode:** Transparent edge reverse proxy streaming content from the origin target while rewriting headers and concealing origin servers.
4. **SSRF & Hop-by-Hop Protection:** Prevents local loopback exploitation and cleans up hop-by-hop headers.
5. **Cyber Themed Interstitials:** Branded neon cyan/green status, 404 Not Found, and 502 Origin Unavailable edge pages.

---

## 🚀 Deployment Instructions

### Method A: Automated Deployment via Bot / CLI

1. Add your Cloudflare API credentials in `.env`:
   ```env
   CLOUDFLARE_API_TOKEN="your_api_token_with_workers_edit_permissions"
   CLOUDFLARE_ACCOUNT_ID="your_account_id"
   CLOUDFLARE_WORKER_NAME="khan-md-domain-router"
   CLOUDFLARE_WORKER_SUBDOMAIN="your-subdomain.workers.dev"
   ```
2. Run the deployment script:
   ```bash
   node cloudflare-worker/deploy.js
   ```

### Method B: Wrangler CLI (Official Cloudflare Tool)

1. Install Wrangler globally or locally:
   ```bash
   npm install -g wrangler
   ```
2. Authenticate:
   ```bash
   wrangler login
   ```
3. Deploy:
   ```bash
   cd cloudflare-worker
   wrangler deploy
   ```

### Method C: Cloudflare Dashboard (100% Free Web Interface)

1. Log in to [Cloudflare Dashboard](https://dash.cloudflare.com/).
2. Navigate to **Workers & Pages** -> **Create Application** -> **Create Worker**.
3. Name it `khan-md-domain-router`.
4. Click **Deploy**.
5. Click **Edit Code**, paste the contents of `worker.js`, and click **Deploy**.
6. Note down your worker's free public URL (e.g., `https://khan-md-domain-router.<your-subdomain>.workers.dev`).
7. In WhatsApp, set it in KHAN MD with:
   ```
   .changedomain setdomain khan-md-domain-router.<your-subdomain>.workers.dev
   ```

---

## 💻 Standalone Local Mode

If you don't configure Cloudflare API tokens, KHAN MD automatically runs the custom domain engine through its built-in Node.js web server (`http://<ip>:3000/d/<alias>`), providing seamless testing and reverse-proxy functionality out of the box!
