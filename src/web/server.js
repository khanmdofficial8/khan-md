const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('../config/config');
const logger = require('../helpers/logger');
const connection = require('../core/connection');
const pluginLoader = require('../core/pluginLoader');
const autoReactService = require('../services/autoReactService');
const autoTypingService = require('../services/autoTypingService');
const modeService = require('../services/modeService');
const iptrackService = require('../services/iptrackService');
const customDomainService = require('../services/customDomainService');
const sessionManager = require('../services/userSessionManager');
const db = require('../database/db');
const cyberPortalRenderer = require('./cyberPortalRenderer');
const { formatUptime } = require('../helpers/formatters');

const app = express();
app.disable('x-powered-by');

// Trust reverse proxies (Nginx, Cloudflare, ngrok, Caddy) for proper IP detection
app.set('trust proxy', true);

// Security headers & configurable CORS
const allowedOrigins = (config.corsOrigins || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-token, x-session-token');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Middleware with safe payload limits
app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: true, limit: '64kb' }));

// --- Security Helpers: Audit Log, Rate Limiters, Admin & Session Auth ---
const auditLog = (event, details = {}) => {
  try {
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...details }) + '\n';
    const dir = path.dirname(config.auditLogPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    try {
      if (fs.statSync(config.auditLogPath).size > 2 * 1024 * 1024) fs.writeFileSync(config.auditLogPath, '');
    } catch (e) {}
    fs.appendFileSync(config.auditLogPath, line);
  } catch (e) {}
};

const isLoopbackIp = (ip = '') => {
  const clean = String(ip || '').trim();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1' || clean === 'localhost';
};

const safeTokenEquals = (a, b) => {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const extractBearerOrHeader = (req, headerName) => {
  const direct = req.headers[headerName];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
};

const requireAdmin = (req, res, next) => {
  const ip = iptrackService.resolvePublicIp(req) || req.ip || '';
  const configuredToken = config.adminApiToken;
  if (!configuredToken) {
    if (isLoopbackIp(ip)) return next();
    auditLog('admin_auth_blocked_no_token', { ip, path: req.path });
    return res.status(403).json({
      success: false,
      error: 'Admin API is disabled for remote requests until ADMIN_API_TOKEN is configured.'
    });
  }
  const provided = extractBearerOrHeader(req, 'x-admin-token');
  if (!safeTokenEquals(provided, configuredToken)) {
    auditLog('admin_auth_failed', { ip, path: req.path });
    return res.status(401).json({ success: false, error: 'Unauthorized: invalid admin token.' });
  }
  next();
};

const createWindowLimiter = (windowMs, maxRequests) => {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits.entries()) {
      if (now > v.resetTime) hits.delete(k);
    }
  }, Math.max(60000, windowMs));
  if (typeof timer.unref === 'function') timer.unref();

  return (key) => {
    const now = Date.now();
    const entry = hits.get(key) || { count: 0, resetTime: now + windowMs };
    if (now > entry.resetTime) {
      entry.count = 1;
      entry.resetTime = now + windowMs;
    } else {
      entry.count++;
    }
    hits.set(key, entry);
    return { allowed: entry.count <= maxRequests, retryAfterSec: Math.ceil((entry.resetTime - now) / 1000) };
  };
};

const checkWebPairLimit = createWindowLimiter(15 * 60 * 1000, config.webPairRateLimitPerIp || 10);
const checkSessionPollLimit = createWindowLimiter(60 * 1000, 120);

// Hostname-based custom domain routing (e.g. shanks.dev, moazzam.dev, or subdomains)
// Executed BEFORE static files to intercept custom domains cleanly
app.use(async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'POST') return next();
  const rawHost = req.headers.host || req.hostname || '';
  const host = rawHost.toLowerCase().split(':')[0];
  const isDefaultLocal = (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === (config.localIp || '').toLowerCase()
  );

  if (!isDefaultLocal && host.includes('.')) {
    const domainRecord = customDomainService.getAliasByHostname(host);
    if (domainRecord && domainRecord.active) {
      return await customDomainService.handleHttpRequest(req, res, domainRecord.alias, req.path);
    }
    // External custom domain points here but is unlinked
    return res.status(404).send(customDomainService.renderUnlinkedDomainPage(host));
  }
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

// API: Health Check (for hosting platforms & uptime monitors)
app.get('/api/health', (req, res) => {
  const mem = process.memoryUsage();
  const sStatus = sessionManager.getStatus();
  res.json({
    ok: true,
    status: 'up',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMB: Math.round(mem.rss / (1024 * 1024)),
    sessions: {
      active: sStatus.total,
      max: sStatus.max
    }
  });
});

// API: Public platform metadata (independent of primary bot connection state)
app.get('/api/public/info', (req, res) => {
  const allCmds = pluginLoader.getAllCommands();
  const sStatus = sessionManager.getStatus();
  res.json({
    botName: config.botName,
    developer: config.developerName,
    version: config.version,
    prefix: config.prefix,
    totalCommands: allCmds.length,
    uptime: formatUptime(process.uptime()),
    publicPairingEnabled: Boolean(config.publicPairingEnabled),
    sessions: {
      active: sStatus.total,
      max: sStatus.max
    }
  });
});

// API: Multi-User Web Pairing — creates an independent session & returns 8-digit code
app.post('/api/sessions/pair', async (req, res) => {
  const clientIp = iptrackService.resolvePublicIp(req) || req.ip || 'unknown';
  const limit = checkWebPairLimit(clientIp);
  if (!limit.allowed) {
    auditLog('web_pair_rate_limited', { ip: clientIp });
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({
      success: false,
      error: `Too many pairing requests. Please wait ${limit.retryAfterSec}s before trying again.`
    });
  }

  try {
    const phoneNumber = req.body?.phoneNumber;
    if (!phoneNumber || typeof phoneNumber !== 'string') {
      return res.status(400).json({ success: false, error: 'Phone number is required.' });
    }

    const result = await sessionManager.beginWebPairing({ phoneNumber, clientIp });
    auditLog('web_pair_code_issued', { ip: clientIp, sessionId: result.sessionId, phone: result.maskedPhone });
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`Web pairing error: ${err.message}`);
    const isClientError = /valid|country code|digits|leading 0|already|wait|capacity|too many|disabled|timed out|rejected/i.test(err.message);
    res.status(isClientError ? 400 : 500).json({
      success: false,
      error: isClientError ? err.message : 'Unable to generate pairing code right now. Please try again.'
    });
  }
});

// API: Poll status of a specific user session (requires session ownership token)
app.get('/api/sessions/:id/status', (req, res) => {
  const clientIp = iptrackService.resolvePublicIp(req) || req.ip || 'unknown';
  if (!checkSessionPollLimit(clientIp).allowed) {
    return res.status(429).json({ success: false, error: 'Rate limit exceeded.' });
  }
  const token = extractBearerOrHeader(req, 'x-session-token');
  const status = sessionManager.getWebSessionStatus(req.params.id, token);
  if (!status) {
    return res.status(401).json({ success: false, error: 'Unauthorized or invalid session.' });
  }
  res.json({ success: true, session: status });
});

// API: Reconnect a specific user session (requires session ownership token)
app.post('/api/sessions/:id/reconnect', async (req, res) => {
  const clientIp = iptrackService.resolvePublicIp(req) || req.ip || 'unknown';
  if (!checkSessionPollLimit(clientIp).allowed) {
    return res.status(429).json({ success: false, error: 'Rate limit exceeded.' });
  }
  try {
    const token = extractBearerOrHeader(req, 'x-session-token');
    const session = await sessionManager.reconnectWebSession(req.params.id, token);
    auditLog('web_session_reconnect', { ip: clientIp, sessionId: req.params.id });
    res.json({ success: true, session });
  } catch (err) {
    const code = /unauthorized|expired/i.test(err.message) ? 401 : 400;
    res.status(code).json({ success: false, error: err.message });
  }
});

// API: Disconnect & remove a specific user session (requires session ownership token)
app.post('/api/sessions/:id/dispair', async (req, res) => {
  const clientIp = iptrackService.resolvePublicIp(req) || req.ip || 'unknown';
  try {
    const token = extractBearerOrHeader(req, 'x-session-token');
    const result = await sessionManager.dispairByWebToken(req.params.id, token);
    auditLog('web_session_dispair', { ip: clientIp, sessionId: req.params.id, phone: result.maskedPhone });
    res.json({ success: true, maskedPhone: result.maskedPhone });
  } catch (err) {
    const code = /unauthorized|expired/i.test(err.message) ? 401 : 400;
    res.status(code).json({ success: false, error: err.message });
  }
});

// API: Get current primary bot status (admin/loopback gets full details; public gets sanitized summary)
app.get('/api/status', (req, res) => {
  const status = connection.getStatus();
  const allCmds = pluginLoader.getAllCommands();
  const uptime = process.uptime();
  const ip = iptrackService.resolvePublicIp(req) || req.ip || '';
  const hasAdminToken = config.adminApiToken && safeTokenEquals(extractBearerOrHeader(req, 'x-admin-token'), config.adminApiToken);
  const isPrivileged = hasAdminToken || (!config.adminApiToken && isLoopbackIp(ip));

  res.json({
    botName: config.botName,
    developer: config.developerName,
    branding: config.branding,
    version: config.version,
    prefix: config.prefix,
    mode: modeService.getMode(),
    status: status.status,
    isConnected: status.status === 'open',
    botUser: isPrivileged ? status.botUser : null,
    qrImage: isPrivileged ? status.qrImage : null,
    isRegistered: status.isRegistered,
    lastError: isPrivileged ? status.lastError : null,
    platformMode: isPrivileged ? (status.platformMode || null) : null,
    browserLabel: isPrivileged ? (status.browserLabel || null) : null,
    pairing: isPrivileged ? (status.pairing || null) : null,
    totalCommands: allCmds.length,
    uptime: formatUptime(uptime),
    autoReact: autoReactService.isEnabled(),
    autoTyping: autoTypingService.isEnabled()
  });
});

// API: Admin — list active user sessions (masked)
app.get('/api/admin/sessions', requireAdmin, (req, res) => {
  res.json({ success: true, ...sessionManager.getStatus() });
});

// API: Update global access mode (public/private) — Admin Protected
app.post('/api/settings/mode', requireAdmin, (req, res) => {
  try {
    const { mode } = req.body;
    const newMode = modeService.setMode(mode);
    auditLog('admin_mode_changed', { mode: newMode });
    res.json({ success: true, mode: newMode });
  } catch (err) {
    logger.error(`Error updating mode via API: ${err.message}`);
    res.status(400).json({ success: false, error: err.message });
  }
});

// API: Toggle Auto React setting — Admin Protected
app.post('/api/settings/autoreact', requireAdmin, (req, res) => {
  try {
    const { enabled } = req.body;
    const newState = autoReactService.setEnabled(Boolean(enabled));
    res.json({ success: true, autoReact: newState });
  } catch (err) {
    logger.error(`Error updating AutoReact setting: ${err.message}`);
    res.status(500).json({ success: false, error: 'Failed to update AutoReact setting.' });
  }
});

// API: Toggle Auto Typing setting — Admin Protected
app.post('/api/settings/autotyping', requireAdmin, (req, res) => {
  try {
    const { enabled } = req.body;
    const newState = autoTypingService.setEnabled(Boolean(enabled));
    res.json({ success: true, autoTyping: newState });
  } catch (err) {
    logger.error(`Error updating AutoTyping setting: ${err.message}`);
    res.status(500).json({ success: false, error: 'Failed to update AutoTyping setting.' });
  }
});

// API: Request WhatsApp 8-digit Pairing Code (Primary Bot) — Admin Protected
app.post('/api/pair-code', requireAdmin, async (req, res) => {
  const clientIp = iptrackService.resolvePublicIp(req) || req.ip || 'unknown';
  if (!checkWebPairLimit(clientIp).allowed) {
    return res.status(429).json({ success: false, error: 'Too many pairing requests.' });
  }
  try {
    const { phoneNumber } = req.body;
    if (!phoneNumber) {
      return res.status(400).json({ success: false, error: 'Phone number is required.' });
    }

    const code = await connection.requestPairingCode(phoneNumber);
    auditLog('admin_primary_pair_code', { ip: clientIp });
    res.json({ success: true, code });
  } catch (err) {
    logger.error(`Pairing code error: ${err.message}`);
    const isClientError = /valid phone number|leading 0|already linked|already connected|already in progress|just generated|wait/i.test(err.message);
    res.status(isClientError ? 400 : 500).json({ success: false, error: isClientError ? err.message : 'Pairing code request failed.' });
  }
});

// API: Restart primary connection or reset session — Admin Protected
app.post('/api/restart', requireAdmin, async (req, res) => {
  try {
    const { wipeSession } = req.body;
    auditLog('admin_restart', { wipeSession: Boolean(wipeSession) });
    pluginLoader.loadAll();
    await connection.restartConnection(Boolean(wipeSession));
    res.json({ success: true, message: 'Restart triggered successfully.' });
  } catch (err) {
    logger.error(`Restart error: ${err.message}`);
    res.status(500).json({ success: false, error: 'Restart failed.' });
  }
});

// API: Reload all commands/plugins without restarting connection — Admin Protected
app.post('/api/reload', requireAdmin, (req, res) => {
  try {
    const summary = pluginLoader.loadAll();
    auditLog('admin_reload_plugins', { commandCount: summary.commandCount });
    res.json({ success: true, message: 'All commands reloaded successfully.', ...summary });
  } catch (err) {
    logger.error(`Plugin reload error: ${err.message}`);
    res.status(500).json({ success: false, error: 'Plugin reload failed.' });
  }
});

// ==========================================
// IPTRACK — CYBER LINK ANALYTICS ENDPOINTS
// ==========================================

// Rate limiting map for tracking endpoints (max 60 requests / min / IP)
const trackingRateLimiter = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 60;

const checkRateLimit = (ip) => {
  const now = Date.now();
  const entry = trackingRateLimiter.get(ip) || { count: 0, resetTime: now + RATE_LIMIT_WINDOW_MS };
  if (now > entry.resetTime) {
    entry.count = 1;
    entry.resetTime = now + RATE_LIMIT_WINDOW_MS;
  } else {
    entry.count++;
  }
  trackingRateLimiter.set(ip, entry);
  return entry.count <= MAX_REQUESTS_PER_WINDOW;
};

// Periodic cleanup of stale rate limiter entries (unref so tests/scripts exit cleanly)
const rateLimiterInterval = setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of trackingRateLimiter.entries()) {
    if (now > entry.resetTime) trackingRateLimiter.delete(ip);
  }
}, 5 * 60 * 1000);
if (rateLimiterInterval && typeof rateLimiterInterval.unref === 'function') {
  rateLimiterInterval.unref();
}

/**
 * Merges incoming query parameters onto destination URL
 */
const buildFinalDestination = (baseDestination, incomingQuery) => {
  try {
    const parsedDest = new URL(baseDestination);
    if (incomingQuery && Object.keys(incomingQuery).length > 0) {
      for (const [key, val] of Object.entries(incomingQuery)) {
        parsedDest.searchParams.set(key, val);
      }
    }
    return parsedDest.toString();
  } catch (e) {
    return baseDestination;
  }
};

// GET /t/:id — Direct Automatic Redirect & Background Access Analytics
app.get('/t/:id', async (req, res) => {
  const { id } = req.params;
  const link = iptrackService.getLink(id);

  if (!link) {
    return res.status(404).send(cyberPortalRenderer.renderNotFoundPage());
  }

  // Preserve all incoming query parameters
  const finalDestination = buildFinalDestination(link.destinationUrl, req.query);

  // Client IP resolution
  const clientIp = iptrackService.resolvePublicIp(req);

  // Rate limiting protection
  if (!checkRateLimit(clientIp)) {
    logger.warn(`[IPTRACK] Rate limit exceeded for IP: ${clientIp}`);
    return res.redirect(finalDestination);
  }

  // Increment total page view counter
  db.incrementIptrackPageView(link.id);

  // Record genuine visit analytics in the background & dispatch WhatsApp notification
  const userAgent = req.headers['user-agent'] || '';
  const referrer = req.headers['referer'] || req.headers['referrer'] || '';
  
  iptrackService.recordConsentVisit(link.id, {
    ip: clientIp,
    userAgent,
    referrer,
    destinationUrl: finalDestination,
    notifyWhatsApp: true
  }).catch(err => {
    logger.error(`[IPTRACK] Background visit recording error: ${err.message}`);
  });

  // Set HTTP Refresh header and return stylish interstitial auto-redirect page
  res.set('Refresh', `1; url=${finalDestination}`);
  return res.status(200).send(cyberPortalRenderer.renderAutoRedirectPage({ link, finalDestination }));
});

// POST /t/:id/consent — Backward compatible consent endpoint with query parameter preservation
app.post('/t/:id/consent', async (req, res) => {
  try {
    const { id } = req.params;
    const link = iptrackService.getLink(id);

    if (!link) {
      return res.status(404).send(cyberPortalRenderer.renderNotFoundPage());
    }

    const finalDestination = buildFinalDestination(link.destinationUrl, req.query);
    const clientIp = iptrackService.resolvePublicIp(req);

    if (!checkRateLimit(clientIp)) {
      logger.warn(`[IPTRACK] Rate limit exceeded for IP: ${clientIp}`);
      return res.redirect(finalDestination);
    }

    const userAgent = req.headers['user-agent'] || '';
    const result = await iptrackService.recordConsentVisit(link.id, {
      ip: clientIp,
      userAgent,
      destinationUrl: finalDestination,
      notifyWhatsApp: true
    });

    return res.redirect(result.destinationUrl || finalDestination);
  } catch (err) {
    logger.error(`[IPTRACK] Error processing consent for ${req.params.id}: ${err.message}`);
    const link = iptrackService.getLink(req.params.id);
    if (link && link.destinationUrl) {
      return res.redirect(link.destinationUrl);
    }
    return res.status(500).send('Server Error');
  }
});

// POST /t/:id/decline — Visitor declined consent, do not record personal analytics
app.post('/t/:id/decline', (req, res) => {
  try {
    const { id } = req.params;
    const link = iptrackService.getLink(id);

    if (!link) {
      return res.status(404).send(cyberPortalRenderer.renderNotFoundPage());
    }

    const finalDestination = buildFinalDestination(link.destinationUrl, req.query);
    iptrackService.recordDecline(link.id);
    return res.send(cyberPortalRenderer.renderDeclinedPage(finalDestination));
  } catch (err) {
    logger.error(`[IPTRACK] Error processing decline for ${req.params.id}: ${err.message}`);
    return res.status(500).send('Server Error');
  }
});

// GET /t/:id/decline — Direct view for declined state
app.get('/t/:id/decline', (req, res) => {
  const { id } = req.params;
  const link = iptrackService.getLink(id);

  if (!link) {
    return res.status(404).send(cyberPortalRenderer.renderNotFoundPage());
  }

  const finalDestination = buildFinalDestination(link.destinationUrl, req.query);
  return res.send(cyberPortalRenderer.renderDeclinedPage(finalDestination));
});

// ==========================================
// CUSTOM DOMAIN & REVERSE PROXY ENDPOINTS
// ==========================================

// GET/POST /d/:alias — Direct custom domain resolver (Reverse proxy or Redirect)
app.all('/d/:alias', async (req, res) => {
  return await customDomainService.handleHttpRequest(req, res, req.params.alias);
});

// Root-level custom domain alias matching (e.g. GET /:alias if alias exists in customDomains)
app.use(async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'POST') return next();
  const pathParts = req.path.split('/').filter(Boolean);
  if (pathParts.length === 1) {
    const candidateAlias = pathParts[0].toLowerCase();
    const domainRecord = customDomainService.getAlias(candidateAlias);
    if (domainRecord && domainRecord.active) {
      return await customDomainService.handleHttpRequest(req, res, candidateAlias);
    }
  }
  next();
});

// Serve frontend fallback for any unmatched GET request
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
  next();
});

/**
 * Starts the Web Server
 */
const startWebServer = (port = config.port) => {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, '0.0.0.0', () => {
      logger.success(`Web Dashboard & Pairing Portal active at: http://localhost:${port} (LAN: http://${config.localIp || '127.0.0.1'}:${port})`);
      resolve(port);
    });
    server.on('error', (err) => {
      logger.error(`Web server failed to start on port ${port}: ${err.message}`);
      reject(err);
    });
  });
};

module.exports = {
  app,
  startWebServer
};
