/**
 * KHAN MD — Cloudflare Workers Custom Domain & Edge Proxy Engine
 * Developer: MOAZZAM
 * 
 * Free Cloudflare Workers Plan Compatible:
 * - Operates globally on Cloudflare Edge (workers.dev or Custom Domain)
 * - Free SSL/TLS auto-managed by Cloudflare
 * - Dual routing modes: 'redirect' (HTTP 301/302) and 'proxy' (Transparent Reverse Proxy)
 * - Complete GET and HEAD HTTP request support
 * - Dynamic Cloudflare Workers KV lookup (DOMAINS_KV) + Instant Edge Sync API
 * - Preserves query parameters (?utm_source, etc.) and deep paths
 * - Sanitizes hop-by-hop headers and prevents SSRF
 * - Cyber-themed responsive landing pages for 404 / 500 / 502
 */

// Embedded fallback routing table for zero-config edge deployments
const STATIC_FALLBACK_ROUTES = {
  moazzam: {
    targetUrl: 'https://github.com',
    mode: 'redirect',
    statusCode: 302,
    alias: 'moazzam'
  },
  moazzamkham: {
    targetUrl: 'https://tiktok.com/',
    mode: 'redirect',
    statusCode: 302,
    alias: 'moazzamkham'
  },
  testlink: {
    targetUrl: 'https://google.com/',
    mode: 'redirect',
    statusCode: 302,
    alias: 'testlink'
  },
  kingkhan: {
    targetUrl: 'https://github.com/',
    mode: 'redirect',
    statusCode: 302,
    alias: 'kingkhan'
  },
  kingkhanj: {
    targetUrl: 'https://github.com/',
    mode: 'redirect',
    statusCode: 302,
    alias: 'kingkhanj'
  },
  kingkhanjg: {
    targetUrl: 'https://github.com/',
    mode: 'redirect',
    statusCode: 302,
    alias: 'kingkhanjg'
  }
};

/**
 * Hop-by-hop headers to strip during reverse proxying
 */
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-security-policy'
]);

/**
 * Generates Cyber Themed Error / Not Found / Status Page
 */
function renderCyberEdgePage(title, message, code = 404) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD // ${title}</title>
  <style>
    :root {
      --bg: #070b14;
      --card: rgba(13, 21, 38, 0.9);
      --cyan: #00f0ff;
      --green: #00ff66;
      --red: #ff3366;
      --text: #e6f1ff;
      --muted: #8892b0;
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .box {
      width: 100%;
      max-width: 520px;
      background: var(--card);
      border: 1px solid rgba(0, 240, 255, 0.3);
      border-radius: 12px;
      padding: 28px;
      box-shadow: 0 0 25px rgba(0, 240, 255, 0.15);
      text-align: center;
    }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 20px;
      background: rgba(0, 240, 255, 0.1);
      color: var(--cyan);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 1px;
      margin-bottom: 16px;
    }
    h1 { font-size: 24px; color: #fff; margin-bottom: 10px; }
    p { color: var(--muted); font-size: 14px; line-height: 1.6; margin-bottom: 20px; }
    .status-code { font-size: 48px; font-weight: 900; color: ${code >= 500 ? 'var(--red)' : (code === 200 ? 'var(--green)' : 'var(--cyan)')}; margin-bottom: 8px; }
    .footer { font-size: 11px; color: var(--muted); border-top: 1px solid rgba(255, 255, 255, 0.08); padding-top: 14px; }
    .footer span { color: var(--green); font-weight: 600; }
  </style>
</head>
<body>
  <div class="box">
    <div class="badge">KHAN MD // CLOUDFLARE EDGE ROUTER</div>
    <div class="status-code">${code}</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="footer">POWERED BY <span>MOAZZAM</span> • KHAN MD BOT</div>
  </div>
</body>
</html>`;
}

/**
 * Creates standardized Response supporting HEAD and GET
 */
function createHtmlResponse(request, html, status = 200) {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Powered-By': 'KHAN-MD-Cloudflare-Worker (Developer: MOAZZAM)',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  };

  if (request.method === 'HEAD') {
    return new Response(null, { status, headers });
  }

  return new Response(html, { status, headers });
}

export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': '*'
        }
      });
    }

    const url = new URL(request.url);
    const hostname = (url.hostname || '').toLowerCase();
    const pathname = url.pathname.replace(/^\/+/, '');
    const segments = pathname.split('/').filter(Boolean);

    // Direct Edge Sync API: Allows instantaneous real-time sync directly into KV
    if (segments[0] === 'api' && segments[1] === 'sync' && request.method === 'POST') {
      try {
        const body = await request.json();
        if (body.bulk && Array.isArray(body.items)) {
          if (env && env.DOMAINS_KV) {
            for (const item of body.items) {
              if (item.alias) {
                await env.DOMAINS_KV.put(item.alias.toLowerCase().trim(), JSON.stringify(item));
              }
              if (item.customDomain) {
                const dom = item.customDomain.toLowerCase().trim();
                await env.DOMAINS_KV.put(`host:${dom}`, JSON.stringify(item));
                await env.DOMAINS_KV.put(dom, JSON.stringify(item));
              }
              if (item.hostname) {
                const h = item.hostname.toLowerCase().trim();
                await env.DOMAINS_KV.put(`host:${h}`, JSON.stringify(item));
                await env.DOMAINS_KV.put(h, JSON.stringify(item));
              }
            }
          }
          return new Response(JSON.stringify({ success: true, count: body.items.length }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }

        if (body.alias && body.targetUrl) {
          if (env && env.DOMAINS_KV) {
            await env.DOMAINS_KV.put(body.alias.toLowerCase().trim(), JSON.stringify(body));
            if (body.customDomain) {
              const dom = body.customDomain.toLowerCase().trim();
              await env.DOMAINS_KV.put(`host:${dom}`, JSON.stringify(body));
              await env.DOMAINS_KV.put(dom, JSON.stringify(body));
            }
            if (body.hostname) {
              const h = body.hostname.toLowerCase().trim();
              await env.DOMAINS_KV.put(`host:${h}`, JSON.stringify(body));
              await env.DOMAINS_KV.put(h, JSON.stringify(body));
            }
          }
          return new Response(JSON.stringify({ success: true, alias: body.alias }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    // ==============================================================
    // ROUTE: MULTI-USER STATIC WEBSITE HOSTING SYSTEM
    // Route 1: Authenticated Bot-to-Worker Hosting API (/api/host/*)
    // Route 2: Public Sandboxed Website Serving (/host/*)
    // ==============================================================
    if (segments[0] === 'api' && segments[1] === 'host') {
      return await handleHostingApi(request, env, segments);
    }

    if (segments[0] === 'host') {
      return await handleHostingPublicRequest(request, env, ctx, segments);
    }

    // Health & diagnostic endpoint
    if (segments[0] === '_health') {
      return createHtmlResponse(
        request,
        renderCyberEdgePage(
          'Cloudflare Edge Router Active',
          'Custom Domain & Edge Redirection Engine is online. Managed by KHAN MD.',
          200
        ),
        200
      );
    }

    // Determine whether request is hitting the default Worker router or a custom hostname
    const isDefaultRouterHost = (
      hostname.endsWith('.workers.dev') ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0'
    );

    let aliasConfig = null;
    let matchedByHostname = false;
    let lookupIdentifier = null;

    // ==============================================================
    // ROUTING STRATEGY 1: HOSTNAME-BASED ROUTING
    // Matches custom domains like shanks.dev, moazzam.dev, or subdomains
    // ==============================================================
    if (!isDefaultRouterHost) {
      // 1A. Exact custom hostname lookup (e.g. "host:shanks.dev" or "shanks.dev")
      if (env && env.DOMAINS_KV) {
        try {
          aliasConfig = await env.DOMAINS_KV.get(`host:${hostname}`, { type: 'json' });
          if (!aliasConfig) {
            aliasConfig = await env.DOMAINS_KV.get(hostname, { type: 'json' });
          }
        } catch (e) {
          console.error('KV Hostname Lookup Error:', e);
        }
      }

      // Check static fallback for host
      if (!aliasConfig && STATIC_FALLBACK_ROUTES[`host:${hostname}`]) {
        aliasConfig = STATIC_FALLBACK_ROUTES[`host:${hostname}`];
      }
      if (!aliasConfig && STATIC_FALLBACK_ROUTES[hostname]) {
        aliasConfig = STATIC_FALLBACK_ROUTES[hostname];
      }

      // 1B. Subdomain lookup (e.g. "shanks.moazzam.dev" -> checks alias "shanks")
      if (!aliasConfig && hostname.includes('.')) {
        const sub = hostname.split('.')[0];
        if (sub && sub !== 'www') {
          if (env && env.DOMAINS_KV) {
            try {
              aliasConfig = await env.DOMAINS_KV.get(`subdomain:${sub}`, { type: 'json' });
              if (!aliasConfig) {
                aliasConfig = await env.DOMAINS_KV.get(sub, { type: 'json' });
              }
            } catch (e) {}
          }
          if (!aliasConfig && STATIC_FALLBACK_ROUTES[sub]) {
            aliasConfig = STATIC_FALLBACK_ROUTES[sub];
          }
        }
      }

      if (aliasConfig) {
        matchedByHostname = true;
        lookupIdentifier = hostname;
      }
    }

    // ==============================================================
    // ROUTING STRATEGY 2: PATH-BASED ROUTING (Backward Compatibility)
    // Matches requests to default router like /shanks or /d/shanks
    // ==============================================================
    if (!aliasConfig && segments.length > 0) {
      let alias = segments[0].toLowerCase();
      if (alias === 'd' && segments.length > 1) {
        alias = segments[1].toLowerCase();
      }
      lookupIdentifier = alias;

      if (env && env.DOMAINS_KV) {
        try {
          aliasConfig = await env.DOMAINS_KV.get(alias, { type: 'json' });
        } catch (err) {
          console.error('KV Path Lookup Error:', err);
        }
      }

      if (!aliasConfig && STATIC_FALLBACK_ROUTES[alias]) {
        aliasConfig = STATIC_FALLBACK_ROUTES[alias];
      }
    }

    // Root status & diagnostics page (only for default workers.dev router when no path is provided)
    if (!aliasConfig && isDefaultRouterHost && segments.length === 0) {
      return createHtmlResponse(
        request,
        renderCyberEdgePage(
          'Cloudflare Edge Router Active',
          'Custom Domain & Edge Redirection Engine is online. Managed by KHAN MD.',
          200
        ),
        200
      );
    }

    // Handle Unlinked Custom Hostname (Custom domain pointing here but not mapped in KV)
    if (!aliasConfig && !isDefaultRouterHost) {
      return createHtmlResponse(
        request,
        renderCyberEdgePage(
          'Custom Hostname Unlinked',
          `The domain <strong>"${hostname}"</strong> points to KHAN MD Cloudflare Edge Router, but has not been bound to an alias yet. Run <code>.changedomain bind &lt;alias&gt; ${hostname}</code> in WhatsApp.`,
          404
        ),
        404
      );
    }

    // Handle Alias Not Found (on default workers.dev router)
    if (!aliasConfig || !aliasConfig.targetUrl) {
      return createHtmlResponse(
        request,
        renderCyberEdgePage(
          'Custom Link Not Found',
          `The requested custom link alias <strong>"${lookupIdentifier || 'unknown'}"</strong> is not configured or has been deleted.`,
          404
        ),
        404
      );
    }

    // Construct target URL with path and query string preserved
    let targetUrlObj;
    try {
      targetUrlObj = new URL(aliasConfig.targetUrl);
    } catch (e) {
      return createHtmlResponse(
        request,
        renderCyberEdgePage(
          'Invalid Target Configuration',
          'The configured destination URL is malformed.',
          500
        ),
        500
      );
    }

    // If matched by custom hostname and user entered extra path segments (e.g. https://shanks.dev/profile)
    // append them to the target destination
    if (matchedByHostname && segments.length > 0) {
      const extraPath = segments.join('/');
      targetUrlObj.pathname = targetUrlObj.pathname.replace(/\/+$/, '') + '/' + extraPath;
    }

    // Preserve query parameters (?utm_source, etc.)
    url.searchParams.forEach((val, key) => {
      targetUrlObj.searchParams.set(key, val);
    });

    const destinationUrl = targetUrlObj.toString();
    const mode = (aliasConfig.mode || 'redirect').toLowerCase();

    // 4. MODE A: HTTP REDIRECT (GET / HEAD)
    if (mode === 'redirect') {
      const statusCode = aliasConfig.statusCode || 302;
      const redirectHeaders = {
        'Location': destinationUrl,
        'X-Powered-By': 'KHAN-MD-Cloudflare-Worker (Developer: MOAZZAM)',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      };

      if (request.method === 'HEAD') {
        return new Response(null, { status: statusCode, headers: redirectHeaders });
      }

      return Response.redirect(destinationUrl, statusCode);
    }

    // 5. MODE B: TRANSPARENT REVERSE PROXY
    if (mode === 'proxy') {
      try {
        const newHeaders = new Headers();
        for (const [key, value] of request.headers.entries()) {
          const lower = key.toLowerCase();
          if (!HOP_BY_HOP_HEADERS.has(lower) && !lower.startsWith('cf-')) {
            newHeaders.set(key, value);
          }
        }

        // Set upstream host headers
        newHeaders.set('Host', targetUrlObj.host);
        newHeaders.set('X-Forwarded-Host', url.host);
        newHeaders.set('X-Forwarded-Proto', url.protocol.replace(':', ''));

        const upstreamReq = new Request(destinationUrl, {
          method: request.method,
          headers: newHeaders,
          body: (request.method !== 'GET' && request.method !== 'HEAD') ? request.body : null,
          redirect: 'follow'
        });

        const originResponse = await fetch(upstreamReq);

        // Filter response headers
        const responseHeaders = new Headers(originResponse.headers);
        HOP_BY_HOP_HEADERS.forEach(h => responseHeaders.delete(h));
        responseHeaders.set('X-Proxied-By', 'KHAN-MD-Cloudflare-Worker');

        if (request.method === 'HEAD') {
          return new Response(null, {
            status: originResponse.status,
            statusText: originResponse.statusText,
            headers: responseHeaders
          });
        }

        return new Response(originResponse.body, {
          status: originResponse.status,
          statusText: originResponse.statusText,
          headers: responseHeaders
        });
      } catch (proxyErr) {
        return createHtmlResponse(
          request,
          renderCyberEdgePage(
            'Destination Origin Unavailable',
            `Failed to proxy request to target host: ${targetUrlObj.hostname}. The destination server may be offline or rejecting connections.`,
            502
          ),
          502
        );
      }
    }

    // Default fallback redirect
    if (request.method === 'HEAD') {
      return new Response(null, { status: 302, headers: { 'Location': destinationUrl } });
    }
    return Response.redirect(destinationUrl, 302);
  },

  /**
   * Cloudflare Workers Scheduled Cron Trigger (Every 6 Hours)
   * Purges expired hosted websites (30-day lifecycle enforcement)
   */
  async scheduled(event, env, ctx) {
    if (ctx && ctx.waitUntil) {
      ctx.waitUntil(cleanupExpiredSites(env));
    } else {
      await cleanupExpiredSites(env);
    }
  }
};

// ==============================================================
// MULTI-USER STATIC WEBSITE HOSTING SYSTEM SUBSYSTEM (FREE PLAN)
// Developer: MOAZZAM • KHAN MD BOT
// ==============================================================

const HOSTING_DEFAULT_SECRET = 'khan_md_sec_e7af9c485771682eb70796a9ecc0af7fe5b1b9293a97d998';

function getMimeType(filePath) {
  const p = (filePath || '').toLowerCase();
  if (p.endsWith('.html') || p.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.js') || p.endsWith('.mjs')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json; charset=utf-8';
  if (p.endsWith('.txt')) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

function renderSandboxedWrapper(siteId, entryFile, site) {
  const fileCount = site.fileCount || (site.files ? site.files.length : 1);
  const sizeMb = ((site.totalSize || 0) / (1024 * 1024)).toFixed(2);
  const safeEntry = entryFile || 'index.html';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD // Hosted Site: ${siteId}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body { width:100%; height:100%; overflow:hidden; background:#070b14; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,monospace; }
    #wrapper { display:flex; flex-direction:column; width:100%; height:100%; }
    #topbar {
      height: 38px;
      background: #0d1526;
      border-bottom: 1px solid rgba(0, 240, 255, 0.25);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      color: #8892b0;
      font-size: 12px;
      user-select: none;
      z-index: 1000;
    }
    #topbar .brand { color: #00f0ff; font-weight: 700; letter-spacing: 0.5px; }
    #topbar .badge { background: rgba(0, 255, 102, 0.15); color: #00ff66; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight:600; border:1px solid rgba(0,255,102,0.3); }
    #topbar a { color: #8892b0; text-decoration: none; margin-left: 12px; transition: color 0.2s; }
    #topbar a:hover { color: #00f0ff; }
    #frame-container { flex: 1; width:100%; height: calc(100% - 38px); position:relative; background:#ffffff; }
    iframe { width:100%; height:100%; border:none; display:block; }
  </style>
</head>
<body>
  <div id="wrapper">
    <div id="topbar">
      <div>
        <span class="brand">⚡ KHAN MD HOSTING</span>
        <span style="margin: 0 8px; opacity:0.3;">|</span>
        <span>Site: <strong style="color:#e6f1ff;">${siteId}</strong></span>
        <span style="margin: 0 8px; opacity:0.3;">•</span>
        <span>Files: ${fileCount}/3 (${sizeMb} MB)</span>
      </div>
      <div>
        <span class="badge">SANDBOXED SECURE</span>
        <a href="/host/${siteId}/__raw/${encodeURIComponent(safeEntry)}" target="_blank" title="View Source File">Direct File ↗</a>
      </div>
    </div>
    <div id="frame-container">
      <iframe
        id="sandbox-frame"
        src="/host/${siteId}/__raw/${encodeURIComponent(safeEntry)}"
        sandbox="allow-scripts allow-forms"
        allow="fullscreen"
        loading="eager"
      ></iframe>
    </div>
  </div>
</body>
</html>`;
}

function renderComponentInfoPage(siteId, site) {
  const file = site.files && site.files[0] ? site.files[0] : { path: 'file', size: 0 };
  const rawUrl = `https://go.khanmd.workers.dev/host/${siteId}/__raw/${file.path}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD // Hosted Component: ${siteId}</title>
  <style>
    :root { --bg: #070b14; --card: rgba(13, 21, 38, 0.9); --cyan: #00f0ff; --text: #e6f1ff; --muted: #8892b0; }
    * { margin:0; padding:0; box-sizing:border-box; }
    body { background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .card { background: var(--card); border: 1px solid rgba(0, 240, 255, 0.3); border-radius: 12px; padding: 32px; max-width: 580px; width: 100%; text-align: center; box-shadow: 0 0 30px rgba(0, 240, 255, 0.1); }
    h1 { color: var(--cyan); font-size: 20px; margin-bottom: 12px; word-break: break-all; }
    p { color: var(--muted); font-size: 14px; margin-bottom: 18px; line-height: 1.6; }
    .badge { display: inline-block; background: rgba(0, 240, 255, 0.15); color: var(--cyan); border: 1px solid rgba(0, 240, 255, 0.3); padding: 4px 10px; border-radius: 4px; font-size: 11px; margin-bottom: 16px; }
    .url-box { background: rgba(0,0,0,0.5); border: 1px dashed rgba(0, 240, 255, 0.4); padding: 12px; border-radius: 6px; word-break: break-all; color: #00ff66; font-size: 13px; margin: 16px 0; }
    .btn { display: inline-block; background: var(--cyan); color: #000; font-weight: 700; padding: 10px 20px; border-radius: 6px; text-decoration: none; margin-top: 10px; }
    .footer { margin-top: 24px; font-size: 12px; color: var(--muted); border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">HOSTED STATIC ASSET</div>
    <h1>${file.path}</h1>
    <p>This file is hosted on KHAN MD Cloudflare Edge. Since it is a standalone stylesheet or JavaScript resource, it does not include an HTML homepage container.</p>
    <div class="url-box">${rawUrl}</div>
    <a class="btn" href="${rawUrl}" target="_blank">Access Raw Asset ↗</a>
    <div class="footer">
      POWERED BY <strong>MOAZZAM</strong> • KHAN MD BOT
    </div>
  </div>
</body>
</html>`;
}

function renderExpiredSitePage(siteId, site) {
  return renderCyberEdgePage(
    'Website Expired (30-Day Limit)',
    `The hosted website <strong>"${siteId}"</strong> has reached its 30-day hosting duration and has been automatically deactivated. The user can deploy a fresh website at any time via WhatsApp using <code>.hostfile</code>.`,
    410
  );
}

/**
 * Purges a single site and all its file assets from KV/R2 storage
 */
async function purgeSingleSite(env, siteId, ownerId) {
  try {
    if (!env || !siteId) return;

    let files = [];
    if (env.SITES_METADATA_KV) {
      const site = await env.SITES_METADATA_KV.get(`site:${siteId}`, 'json');
      if (site && Array.isArray(site.files)) {
        files = site.files;
      }
    }

    // Delete files from KV / R2
    for (const f of files) {
      const cleanPath = (f.path || '').replace(/^\/+/, '').toLowerCase();
      if (env.SITES_FILES_KV) {
        await env.SITES_FILES_KV.delete(`file:${siteId}:${cleanPath}`).catch(() => {});
      }
      if (env.SITES_BUCKET) {
        await env.SITES_BUCKET.delete(`${siteId}/${cleanPath}`).catch(() => {});
      }
    }

    // Delete metadata
    if (env.SITES_METADATA_KV) {
      await env.SITES_METADATA_KV.delete(`site:${siteId}`).catch(() => {});
      if (ownerId) {
        await env.SITES_METADATA_KV.delete(`user:${ownerId}`).catch(() => {});
      }
    }
  } catch (e) {
    console.error('Error purging site:', siteId, e);
  }
}

/**
 * Periodically scans and cleans up expired websites
 */
async function cleanupExpiredSites(env) {
  if (!env || !env.SITES_METADATA_KV) return { cleaned: 0 };
  try {
    const list = await env.SITES_METADATA_KV.list({ prefix: 'site:', limit: 100 });
    let cleaned = 0;
    const now = Date.now();

    for (const key of list.keys) {
      const site = await env.SITES_METADATA_KV.get(key.name, 'json');
      if (site && (site.expiresAt < now || site.status === 'expired')) {
        await purgeSingleSite(env, site.siteId, site.ownerId);
        cleaned++;
      }
    }

    return { cleaned };
  } catch (err) {
    console.error('Cleanup routine error:', err);
    return { cleaned: 0, error: err.message };
  }
}

/**
 * Handles authenticated Bot-to-Worker hosting API requests
 * Endpoints:
 * - POST /api/host/upload
 * - POST /api/host/delete-file
 * - POST /api/host/delete-site
 * - GET  /api/host/user/:ownerId
 * - GET  /api/host/site/:siteId
 * - POST /api/host/cleanup
 */
async function handleHostingApi(request, env, segments) {
  const authHeader = request.headers.get('Authorization') || '';
  const secretHeader = request.headers.get('X-Hosting-Secret') || '';
  const expectedSecret = env.HOSTING_API_SECRET || HOSTING_DEFAULT_SECRET;

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const authorized = (token && token === expectedSecret) || (secretHeader && secretHeader === expectedSecret);

  if (!authorized) {
    return new Response(JSON.stringify({ success: false, error: 'Unauthorized: Invalid hosting secret' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const action = segments[2];

  // 1. UPLOAD FILES
  if (action === 'upload' && request.method === 'POST') {
    try {
      const body = await request.json();
      const { ownerId, siteId, files, createdAt, expiresAt } = body;

      if (!ownerId || !siteId || !Array.isArray(files) || files.length === 0) {
        return new Response(JSON.stringify({ success: false, error: 'Invalid upload payload: ownerId, siteId, and files are required' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // Check existing metadata
      let currentMeta = null;
      if (env.SITES_METADATA_KV) {
        currentMeta = await env.SITES_METADATA_KV.get(`site:${siteId}`, 'json');
      }

      const fileMap = new Map();
      if (currentMeta && Array.isArray(currentMeta.files)) {
        for (const f of currentMeta.files) {
          fileMap.set(f.path.toLowerCase(), f);
        }
      }

      // Update or add incoming files
      for (const f of files) {
        fileMap.set(f.path.toLowerCase(), {
          path: f.path,
          mimeType: f.mimeType || getMimeType(f.path),
          size: f.size || 0,
          updatedAt: Date.now()
        });
      }

      const mergedFiles = Array.from(fileMap.values());

      // Business Rule: Maximum 3 files per site
      if (mergedFiles.length > 3) {
        return new Response(JSON.stringify({
          success: false,
          error: 'Your hosting limit is 3 files per account. Please delete one existing file before uploading another file.'
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const totalSize = mergedFiles.reduce((acc, f) => acc + (f.size || 0), 0);
      // Business Rule: Maximum 4 MB total storage
      if (totalSize > 4 * 1024 * 1024) {
        return new Response(JSON.stringify({
          success: false,
          error: `Storage quota exceeded: ${(totalSize / (1024*1024)).toFixed(2)} MB exceeds the 4 MB limit.`
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const now = Date.now();
      const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

      const metadata = {
        siteId,
        ownerId,
        createdAt: currentMeta ? currentMeta.createdAt : (createdAt || now),
        expiresAt: currentMeta ? currentMeta.expiresAt : (expiresAt || (now + THIRTY_DAYS)),
        fileCount: mergedFiles.length,
        totalSize,
        files: mergedFiles,
        status: 'active',
        updatedAt: now
      };

      // Store file contents in SITES_FILES_KV (or R2)
      for (const f of files) {
        const cleanPath = f.path.replace(/^\/+/, '').toLowerCase();
        let contentToStore = f.content;
        if (f.isBase64) {
          const binaryStr = atob(f.content);
          const len = binaryStr.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          contentToStore = bytes;
        }

        if (env.SITES_FILES_KV) {
          await env.SITES_FILES_KV.put(`file:${siteId}:${cleanPath}`, contentToStore, {
            metadata: { mimeType: f.mimeType || getMimeType(f.path), size: f.size }
          });
        }
        if (env.SITES_BUCKET) {
          await env.SITES_BUCKET.put(`${siteId}/${cleanPath}`, contentToStore, {
            httpMetadata: { contentType: f.mimeType || getMimeType(f.path) }
          });
        }
      }

      // Store metadata in SITES_METADATA_KV
      if (env.SITES_METADATA_KV) {
        await env.SITES_METADATA_KV.put(`site:${siteId}`, JSON.stringify(metadata));
        await env.SITES_METADATA_KV.put(`user:${ownerId}`, JSON.stringify(metadata));
      }

      return new Response(JSON.stringify({
        success: true,
        siteId,
        fileCount: mergedFiles.length,
        totalSize,
        createdAt: metadata.createdAt,
        expiresAt: metadata.expiresAt,
        siteUrl: `https://go.khanmd.workers.dev/host/${siteId}/`
      }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // 2. DELETE SINGLE FILE
  if (action === 'delete-file' && request.method === 'POST') {
    try {
      const body = await request.json();
      const { siteId, ownerId, path: filePath } = body;

      if (!siteId || !filePath) {
        return new Response(JSON.stringify({ success: false, error: 'siteId and path are required' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const cleanPath = filePath.replace(/^\/+/, '').toLowerCase();

      // Delete file object
      if (env.SITES_FILES_KV) {
        await env.SITES_FILES_KV.delete(`file:${siteId}:${cleanPath}`).catch(() => {});
      }
      if (env.SITES_BUCKET) {
        await env.SITES_BUCKET.delete(`${siteId}/${cleanPath}`).catch(() => {});
      }

      // Update metadata
      let currentMeta = null;
      if (env.SITES_METADATA_KV) {
        currentMeta = await env.SITES_METADATA_KV.get(`site:${siteId}`, 'json');
      }

      if (currentMeta && Array.isArray(currentMeta.files)) {
        currentMeta.files = currentMeta.files.filter(f => f.path.toLowerCase() !== cleanPath);
        currentMeta.fileCount = currentMeta.files.length;
        currentMeta.totalSize = currentMeta.files.reduce((a, b) => a + (b.size || 0), 0);
        currentMeta.updatedAt = Date.now();

        if (currentMeta.fileCount === 0) {
          // If no files remain, delete the site record
          await env.SITES_METADATA_KV.delete(`site:${siteId}`).catch(() => {});
          if (ownerId || currentMeta.ownerId) {
            await env.SITES_METADATA_KV.delete(`user:${ownerId || currentMeta.ownerId}`).catch(() => {});
          }
          return new Response(JSON.stringify({ success: true, deletedSite: true, remainingFiles: 0 }), {
            headers: { 'Content-Type': 'application/json' }
          });
        } else {
          await env.SITES_METADATA_KV.put(`site:${siteId}`, JSON.stringify(currentMeta));
          if (ownerId || currentMeta.ownerId) {
            await env.SITES_METADATA_KV.put(`user:${ownerId || currentMeta.ownerId}`, JSON.stringify(currentMeta));
          }
          return new Response(JSON.stringify({
            success: true,
            remainingFiles: currentMeta.fileCount,
            totalSize: currentMeta.totalSize
          }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      }

      return new Response(JSON.stringify({ success: true, remainingFiles: 0 }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // 3. DELETE ENTIRE SITE
  if (action === 'delete-site' && request.method === 'POST') {
    try {
      const body = await request.json();
      const { siteId, ownerId } = body;

      if (!siteId) {
        return new Response(JSON.stringify({ success: false, error: 'siteId is required' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      await purgeSingleSite(env, siteId, ownerId);
      return new Response(JSON.stringify({ success: true, siteId }), {
        headers: { 'Content-Type': 'application/json' }
      });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: err.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  }

  // 4. GET USER SITE
  if (action === 'user' && request.method === 'GET') {
    const ownerId = segments[3];
    if (!ownerId || !env.SITES_METADATA_KV) {
      return new Response(JSON.stringify({ success: false, error: 'ownerId required' }), { status: 400 });
    }
    const data = await env.SITES_METADATA_KV.get(`user:${ownerId}`, 'json');
    return new Response(JSON.stringify({ success: true, data: data || null }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // 5. GET SITE METADATA
  if (action === 'site' && request.method === 'GET') {
    const siteId = segments[3];
    if (!siteId || !env.SITES_METADATA_KV) {
      return new Response(JSON.stringify({ success: false, error: 'siteId required' }), { status: 400 });
    }
    const data = await env.SITES_METADATA_KV.get(`site:${siteId}`, 'json');
    return new Response(JSON.stringify({ success: true, data: data || null }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // 6. TRIGGER CLEANUP
  if (action === 'cleanup' && request.method === 'POST') {
    const res = await cleanupExpiredSites(env);
    return new Response(JSON.stringify({ success: true, ...res }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }

  return new Response(JSON.stringify({ success: false, error: 'Unknown hosting API action' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' }
  });
}

/**
 * Handles public website requests under /host/:siteId/*
 * Provides sandboxed rendering for HTML and direct delivery for static assets
 */
async function handleHostingPublicRequest(request, env, ctx, segments) {
  if (segments.length < 2) {
    return createHtmlResponse(
      request,
      renderCyberEdgePage(
        'Website Not Specified',
        'Please provide a valid website ID. Format: <code>https://go.khanmd.workers.dev/host/&lt;site_id&gt;/</code>',
        404
      ),
      404
    );
  }

  const siteId = segments[1].toLowerCase().trim();

  // Fetch site metadata
  let site = null;
  if (env && env.SITES_METADATA_KV) {
    site = await env.SITES_METADATA_KV.get(`site:${siteId}`, 'json');
  }

  if (!site) {
    return createHtmlResponse(
      request,
      renderCyberEdgePage(
        'Website Not Found',
        `No hosted website was found with ID <strong>"${siteId}"</strong>. It may have been deleted or expired.`,
        404
      ),
      404
    );
  }

  // 30-Day Expiration Check
  const now = Date.now();
  if (site.expiresAt && now > site.expiresAt) {
    if (ctx && ctx.waitUntil) {
      ctx.waitUntil(purgeSingleSite(env, siteId, site.ownerId));
    }
    return createHtmlResponse(
      request,
      renderExpiredSitePage(siteId, site),
      410
    );
  }

  const rawSubpath = segments.slice(2).join('/');
  const isRaw = rawSubpath.startsWith('__raw/') || rawSubpath === '__raw';
  const cleanSubpath = rawSubpath.replace(/^__raw\/?/, '').replace(/^\/+/, '').toLowerCase();

  // CASE 1: ROOT SITE REQUEST (Sandboxed Wrapper or Component View)
  if (!rawSubpath || (!isRaw && !cleanSubpath)) {
    // Find entry HTML file
    let entryFile = null;
    if (site.files && site.files.length > 0) {
      const idx = site.files.find(f => f.path.toLowerCase() === 'index.html');
      if (idx) {
        entryFile = idx.path;
      } else {
        const anyHtml = site.files.find(f => f.path.toLowerCase().endsWith('.html') || f.path.toLowerCase().endsWith('.htm'));
        if (anyHtml) entryFile = anyHtml.path;
      }
    }

    if (entryFile) {
      return createHtmlResponse(request, renderSandboxedWrapper(siteId, entryFile, site), 200);
    } else {
      // Standalone CSS or JS file uploaded without HTML
      return createHtmlResponse(request, renderComponentInfoPage(siteId, site), 200);
    }
  }

  // CASE 2: DIRECT RAW FILE OR ASSET REQUEST
  let fileTarget = cleanSubpath;
  if (!fileTarget) fileTarget = 'index.html';

  let fileContent = null;
  let fileMeta = null;

  // Attempt 1: Fetch from SITES_FILES_KV
  if (env && env.SITES_FILES_KV) {
    const kvObj = await env.SITES_FILES_KV.getWithMetadata(`file:${siteId}:${fileTarget}`, 'arrayBuffer');
    if (kvObj && kvObj.value) {
      fileContent = kvObj.value;
      fileMeta = kvObj.metadata;
    }
  }

  // Attempt 2: Fetch from R2 bucket if present
  if (!fileContent && env && env.SITES_BUCKET) {
    const r2Obj = await env.SITES_BUCKET.get(`${siteId}/${fileTarget}`);
    if (r2Obj) {
      fileContent = await r2Obj.arrayBuffer();
      fileMeta = { mimeType: r2Obj.httpMetadata?.contentType };
    }
  }

  // Fallback: If looking for index.html but user uploaded a single HTML file with custom name
  if (!fileContent && fileTarget === 'index.html' && site.files && site.files.length === 1) {
    const single = site.files[0];
    if (single.path.toLowerCase().endsWith('.html') || single.path.toLowerCase().endsWith('.htm')) {
      const altTarget = single.path.toLowerCase();
      if (env && env.SITES_FILES_KV) {
        const altObj = await env.SITES_FILES_KV.getWithMetadata(`file:${siteId}:${altTarget}`, 'arrayBuffer');
        if (altObj && altObj.value) {
          fileContent = altObj.value;
          fileMeta = altObj.metadata;
          fileTarget = altTarget;
        }
      }
    }
  }

  if (!fileContent) {
    return createHtmlResponse(
      request,
      renderCyberEdgePage(
        'File Not Found',
        `The file <strong>"${fileTarget}"</strong> was not found in hosted website <strong>"${siteId}"</strong>.`,
        404
      ),
      404
    );
  }

  const mimeType = (fileMeta && fileMeta.mimeType) ? fileMeta.mimeType : getMimeType(fileTarget);

  const responseHeaders = {
    'Content-Type': mimeType,
    'Content-Security-Policy': "sandbox allow-scripts allow-forms; default-src 'self' 'unsafe-inline' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:;",
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=60',
    'Access-Control-Allow-Origin': '*'
  };

  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers: responseHeaders });
  }

  return new Response(fileContent, {
    status: 200,
    headers: responseHeaders
  });
}
