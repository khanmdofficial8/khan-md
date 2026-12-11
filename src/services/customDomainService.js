/**
 * KHAN MD — Advanced Custom Domain & Cloudflare Workers System Service
 * Developer: MOAZZAM
 * 
 * Provides production-grade custom domain routing, alias management, and edge integration:
 * - Strict URL validation & SSRF/loopback protection
 * - Dynamic alias creation, updates, and deletion
 * - Support for Cloudflare Workers (workers.dev free subdomain & custom domains)
 * - Dual routing architecture: 'redirect' (HTTP 301/302) and 'proxy' (Transparent Reverse Proxy)
 * - Query parameter preservation across redirects and reverse proxy requests
 * - Upstream error resilience with stylish 502/404 cyber interstitials
 * - Cloudflare API synchronization for Workers KV
 * - Branded WhatsApp UI cards
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');
const axios = require('axios');
const dns = require('dns').promises;
const config = require('../config/config');
const logger = require('../helpers/logger');
const db = require('../database/db');
const { formatUptime } = require('../helpers/formatters');

// Reserved system paths that cannot be claimed as aliases
const RESERVED_ALIASES = new Set([
  'api', 'admin', 'login', 'health', '_health', 'd', 't', 'static', 'public',
  'dashboard', 'qr', 'pair', 'webhook', 'favicon.ico', 'robots.txt'
]);

// Hop-by-hop headers to strip during reverse proxying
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

class CustomDomainService {
  constructor() {
    this.defaultOrigin = config.channelUrl || 'https://github.com';
    this.migrateLegacyDomains();

    // Synchronize all existing database aliases to Cloudflare Edge KV on startup
    const t1 = setTimeout(() => {
      this.syncAllAliasesToKv().catch(() => {});
    }, 1500);
    if (t1.unref) t1.unref();

    // Standing background health sync every 5 minutes (unref prevents hanging test processes)
    const t2 = setInterval(() => {
      this.syncAllAliasesToKv().catch(() => {});
    }, 300000);
    if (t2.unref) t2.unref();
  }

  /**
   * Automatically migrates legacy aliases to the current active domain
   */
  migrateLegacyDomains() {
    try {
      const activeDomain = this.getActiveDomain();
      const all = db.getAllCustomDomains();
      let migrated = 0;
      for (const item of all) {
        if (!item.customDomain && (item.domain !== activeDomain || (item.customUrl && !item.customUrl.includes(activeDomain)))) {
          item.domain = activeDomain;
          item.customUrl = this.buildCustomUrl(item.alias, item);
          item.updatedAt = Date.now();
          db.saveCustomDomain(item.alias, item);
          migrated++;
        }
      }
      if (migrated > 0) {
        logger.info(`[CustomDomainService] Auto-migrated ${migrated} legacy aliases to active domain "${activeDomain}"`);
      }
    } catch (e) {
      logger.warn(`[CustomDomainService] Domain migration note: ${e.message}`);
    }
  }

  /**
   * Validates target URL against malicious schemes and loopback addresses
   * @param {string} rawUrl 
   * @returns {{ valid: boolean, url?: string, hostname?: string, error?: string }}
   */
  validateUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return { valid: false, error: 'URL string is required.' };
    }

    const trimmed = rawUrl.trim();
    if (trimmed.length < 4 || trimmed.length > 2048) {
      return { valid: false, error: 'URL must be between 4 and 2048 characters.' };
    }

    // Explicitly disallow dangerous schemes
    const lower = trimmed.toLowerCase();
    const disallowedSchemes = ['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:'];
    for (const scheme of disallowedSchemes) {
      if (lower.startsWith(scheme)) {
        return { valid: false, error: `Protocol "${scheme}" is not permitted for security reasons.` };
      }
    }

    let parsed;
    try {
      // Auto-prefix https:// if missing protocol
      const candidate = (lower.startsWith('http://') || lower.startsWith('https://'))
        ? trimmed
        : `https://${trimmed}`;
      parsed = new URL(candidate);
    } catch (e) {
      return { valid: false, error: 'Malformed URL format. Must be a valid HTTP or HTTPS address.' };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, error: 'Only HTTP and HTTPS protocols are supported.' };
    }

    const host = parsed.hostname.toLowerCase();

    // Check for loopback and private IP injection (SSRF prevention)
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return { valid: false, error: 'Localhost and private loopback addresses are not permitted.' };
    }

    // Check IPv4 private subnets
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host) ||
        /^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) {
      return { valid: false, error: 'Private RFC 1918 internal IP addresses are prohibited.' };
    }

    // Must have a valid dot for external domain unless it is an allowed test host
    if (!host.includes('.')) {
      return { valid: false, error: 'Target host must be a fully qualified domain name.' };
    }

    return {
      valid: true,
      url: parsed.toString(),
      hostname: host
    };
  }

  /**
   * Validates custom alias format
   * @param {string} alias 
   * @returns {{ valid: boolean, alias?: string, error?: string }}
   */
  validateAlias(alias) {
    if (!alias || typeof alias !== 'string') {
      return { valid: false, error: 'Alias is required. Example: moazzam' };
    }

    const clean = alias.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    if (clean.length < 2 || clean.length > 32) {
      return { valid: false, error: 'Alias must be between 2 and 32 characters long.' };
    }

    if (!/^[a-z0-9_-]+$/.test(clean)) {
      return { valid: false, error: 'Alias can only contain alphanumeric characters, hyphens, and underscores.' };
    }

    if (RESERVED_ALIASES.has(clean)) {
      return { valid: false, error: `Alias "${clean}" is reserved by system routing.` };
    }

    return { valid: true, alias: clean };
  }

  /**
   * Validates custom domain hostname format (e.g. shanks.dev, moazzam.dev, links.mybrand.com)
   * @param {string} rawDomain
   * @returns {{ valid: boolean, domain?: string, error?: string }}
   */
  validateCustomDomain(rawDomain) {
    if (!rawDomain || typeof rawDomain !== 'string') {
      return { valid: false, error: 'Custom domain hostname is required. Example: shanks.dev' };
    }

    const clean = rawDomain.trim().toLowerCase()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '')
      .split(':')[0]
      .split('/')[0];

    if (clean.length < 4 || clean.length > 253) {
      return { valid: false, error: 'Custom domain must be between 4 and 253 characters.' };
    }

    // Must be a valid fully qualified domain name (FQDN)
    const fqdnRegex = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
    if (!fqdnRegex.test(clean)) {
      return { valid: false, error: 'Invalid domain syntax. Must be a valid domain name like shanks.dev or links.mybrand.com' };
    }

    // Prohibit loopback, local, and private domains
    if (
      clean === 'localhost' ||
      clean.endsWith('.local') ||
      clean.endsWith('.internal') ||
      clean.endsWith('.localhost') ||
      clean.endsWith('.onion') ||
      clean === '127.0.0.1' ||
      clean === '0.0.0.0'
    ) {
      return { valid: false, error: 'Private, loopback, and local domains are prohibited.' };
    }

    return { valid: true, domain: clean };
  }

  /**
   * Verifies DNS resolution for custom domain
   * @param {string} domain
   * @returns {Promise<{ verified: boolean, type?: string, target?: string, ips?: string[], error?: string, message?: string }>}
   */
  async verifyDomainDns(domain) {
    const cleanDomain = domain.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').split('/')[0];
    const workerDomain = config.cloudflareWorkerSubdomain || `${config.cloudflareWorkerName}.khanmd.workers.dev`;

    try {
      // 1. Check CNAME record
      const cnames = await dns.resolveCname(cleanDomain).catch(() => []);
      const pointsToWorker = cnames.some(c =>
        c.toLowerCase().includes('workers.dev') ||
        c.toLowerCase().includes('cloudflare') ||
        c.toLowerCase().includes(workerDomain.toLowerCase())
      );
      if (pointsToWorker) {
        return {
          verified: true,
          type: 'CNAME',
          target: cnames[0],
          message: `CNAME properly points to Cloudflare Edge (${cnames[0]}).`
        };
      }

      // 2. Check A / AAAA records
      const aRecords = await dns.resolve4(cleanDomain).catch(() => []);
      if (aRecords.length > 0) {
        return {
          verified: true,
          type: 'A',
          ips: aRecords,
          message: `A record detected pointing to: ${aRecords.join(', ')}.`
        };
      }

      return {
        verified: false,
        error: `No active DNS records detected for "${cleanDomain}".\nTo activate, add a CNAME pointing to:\n${workerDomain}`
      };
    } catch (e) {
      return {
        verified: false,
        error: `DNS lookup failed for "${cleanDomain}": ${e.message}\nMake sure your domain is registered and nameservers are active.`
      };
    }
  }

  /**
   * Resolves the primary active domain
   * Priority: DB activeDomain > .env CUSTOM_DOMAIN > .env CLOUDFLARE_WORKER_SUBDOMAIN > workerName.moazzamkhan8099.workers.dev
   * @returns {string}
   */
  getActiveDomain() {
    const dbConfig = db.getDomainConfig();
    if (dbConfig && dbConfig.activeDomain) {
      return dbConfig.activeDomain;
    }

    if (config.customDomain) {
      return config.customDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    }

    if (config.cloudflareWorkerSubdomain) {
      return config.cloudflareWorkerSubdomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    }

    const workerName = config.cloudflareWorkerName || 'go';
    return `${workerName}.khanmd.workers.dev`;
  }

  /**
   * Generates a live worldwide public .com redirect link via TinyURL bridge
   * @param {string} targetUrl 
   * @param {string} alias 
   * @returns {Promise<string|null>}
   */
  async createPublicShortLink(targetUrl, alias) {
    try {
      const endpoint = `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}&alias=${encodeURIComponent(alias)}`;
      const res = await axios.get(endpoint, { timeout: 1500 });
      if (res.status === 200 && typeof res.data === 'string' && res.data.startsWith('http')) {
        return res.data.trim();
      }
    } catch (e) {
      // If preferred alias is taken, generate default short link
      try {
        const fallbackEndpoint = `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}`;
        const fbRes = await axios.get(fallbackEndpoint, { timeout: 1500 });
        if (fbRes.status === 200 && typeof fbRes.data === 'string' && fbRes.data.startsWith('http')) {
          return fbRes.data.trim();
        }
      } catch (fbErr) {}
    }
    return null;
  }

  /**
   * Generates the custom link URL for an alias
   * If a custom domain is bound (e.g. shanks.dev), outputs the clean short hostname format: https://shanks.dev
   * Otherwise outputs the standard Cloudflare Worker URL or active domain URL
   * @param {string} alias 
   * @param {object|null} record
   * @returns {string}
   */
  buildCustomUrl(alias, record = null) {
    const item = record || this.getAlias(alias);
    if (item && item.customDomain) {
      return `https://${item.customDomain}`;
    }

    const domain = this.getActiveDomain();
    const cleanAlias = alias.toLowerCase().trim();

    // If using Cloudflare Worker or standard domain (port 80/443), route directly at /:alias
    if (domain.includes('.workers.dev') || (!domain.includes(':') && !domain.includes('localhost'))) {
      const proto = domain.includes('.workers.dev') || !domain.includes('localhost') ? 'https' : 'http';
      return `${proto}://${domain}/${cleanAlias}`;
    }

    // For standalone local bot web server, route via /d/:alias
    const proto = domain.startsWith('http') ? '' : 'http://';
    return `${proto}${domain}/d/${cleanAlias}`;
  }

  /**
   * Creates a new custom URL alias configuration
   * @param {string} rawAlias 
   * @param {string} rawTargetUrl 
   * @param {object} options 
   * @returns {{ success: boolean, data?: object, error?: string }}
   */
  async createAlias(rawAlias, rawTargetUrl = '', options = {}) {
    const aliasCheck = this.validateAlias(rawAlias);
    if (!aliasCheck.valid) {
      return { success: false, error: aliasCheck.error };
    }

    const alias = aliasCheck.alias;

    // Check if alias already exists
    const existing = db.getCustomDomain(alias);
    if (existing) {
      return {
        success: false,
        error: `Custom alias *${alias}* is already configured!\nTarget: ${existing.targetUrl}\nUse *.changedomain update ${alias} <url>* to modify it, or choose another alias.`
      };
    }

    // Determine target URL (defaults gracefully if not provided)
    let target = rawTargetUrl ? rawTargetUrl.trim() : '';
    let isDefaultTarget = false;

    if (!target) {
      target = this.defaultOrigin;
      isDefaultTarget = true;
    }

    const urlCheck = this.validateUrl(target);
    if (!urlCheck.valid) {
      return { success: false, error: urlCheck.error };
    }

    // Optional custom domain binding at creation
    let customDomain = null;
    let dnsVerified = false;
    if (options.customDomain) {
      const domainCheck = this.validateCustomDomain(options.customDomain);
      if (!domainCheck.valid) {
        return { success: false, error: domainCheck.error };
      }
      customDomain = domainCheck.domain;

      // Check conflict
      const all = db.getAllCustomDomains();
      const conflict = all.find(item => item.customDomain && item.customDomain.toLowerCase() === customDomain);
      if (conflict) {
        return { success: false, error: `Domain *${customDomain}* is already bound to alias *${conflict.alias}*.` };
      }

      if (options.skipDnsCheck) {
        dnsVerified = true;
      }
    }

    const activeDomain = this.getActiveDomain();
    const mode = (options.mode || config.defaultDomainMode || 'redirect').toLowerCase();
    const customUrl = customDomain ? `https://${customDomain}` : this.buildCustomUrl(alias);

    // Generate worldwide working .com redirect link
    let publicComUrl = null;
    try {
      publicComUrl = await this.createPublicShortLink(urlCheck.url, alias);
    } catch (e) {}

    const record = {
      alias,
      targetUrl: urlCheck.url,
      targetHost: urlCheck.hostname,
      domain: activeDomain,
      customDomain,
      dnsVerified,
      customUrl,
      publicComUrl,
      mode: mode === 'proxy' ? 'proxy' : 'redirect',
      statusCode: options.statusCode || 302,
      ownerNumber: options.ownerNumber || config.ownerNumbers[0],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      visitsCount: 0,
      active: true,
      isDefaultTarget
    };

    db.saveCustomDomain(alias, record);
    logger.info(`[CustomDomainService] Created alias "${alias}" -> ${urlCheck.url} (Mode: ${record.mode}, Domain: ${customDomain || 'none'})`);

    // Synchronize alias to Cloudflare Workers KV
    await this.syncToCloudflareKv(alias, record).catch(() => {});

    return {
      success: true,
      data: record
    };
  }

  /**
   * Binds a verified custom domain hostname (e.g. shanks.dev) to an existing alias
   * @param {string} rawAlias 
   * @param {string} rawDomain 
   * @param {object} options 
   * @returns {Promise<{ success: boolean, data?: object, dnsCheck?: object, error?: string }>}
   */
  async bindCustomDomain(rawAlias, rawDomain, options = {}) {
    const aliasCheck = this.validateAlias(rawAlias);
    if (!aliasCheck.valid) {
      return { success: false, error: aliasCheck.error };
    }
    const alias = aliasCheck.alias;

    const existing = db.getCustomDomain(alias);
    if (!existing) {
      return { success: false, error: `Custom alias *${alias}* was not found. Create it first using *.changedomain create ${alias} <destinationURL>*.` };
    }

    // Owner authorization & user isolation
    const sender = options.senderNumber ? String(options.senderNumber).replace(/[^0-9]/g, '') : null;
    const owner = existing.ownerNumber ? String(existing.ownerNumber).replace(/[^0-9]/g, '') : null;
    if (sender && owner && sender !== owner && !options.isOwner) {
      return { success: false, error: 'Access Denied: Only the creator of this alias can bind or modify its custom domain.' };
    }

    const domainCheck = this.validateCustomDomain(rawDomain);
    if (!domainCheck.valid) {
      return { success: false, error: domainCheck.error };
    }
    const customDomain = domainCheck.domain;

    // Check if domain is already bound to another alias (prevents hijacking)
    const all = db.getAllCustomDomains();
    const conflict = all.find(item => item.alias !== alias && item.customDomain && item.customDomain.toLowerCase() === customDomain);
    if (conflict) {
      return {
        success: false,
        error: `Custom domain *${customDomain}* is already bound to alias *${conflict.alias}*.`
      };
    }

    // Perform DNS verification
    let dnsCheck = { verified: false, note: 'DNS check skipped' };
    if (!options.skipDnsCheck) {
      dnsCheck = await this.verifyDomainDns(customDomain).catch(err => ({ verified: false, error: err.message }));
    } else {
      dnsCheck = { verified: true, message: 'Verified (pre-validated)' };
    }

    const updated = {
      ...existing,
      customDomain,
      customUrl: `https://${customDomain}`,
      dnsVerified: Boolean(dnsCheck.verified),
      updatedAt: Date.now()
    };

    db.saveCustomDomain(alias, updated);
    logger.info(`[CustomDomainService] Bound custom domain "${customDomain}" to alias "${alias}"`);

    // Synchronize to Cloudflare KV
    await this.syncToCloudflareKv(alias, updated).catch(() => {});

    return {
      success: true,
      data: updated,
      dnsCheck
    };
  }

  /**
   * Unbinds custom domain hostname from an alias
   * @param {string} rawAlias 
   * @param {object} options 
   * @returns {Promise<{ success: boolean, data?: object, unboundDomain?: string, error?: string }>}
   */
  async unbindCustomDomain(rawAlias, options = {}) {
    const aliasCheck = this.validateAlias(rawAlias);
    if (!aliasCheck.valid) {
      return { success: false, error: aliasCheck.error };
    }
    const alias = aliasCheck.alias;

    const existing = db.getCustomDomain(alias);
    if (!existing) {
      return { success: false, error: `Custom alias *${alias}* not found.` };
    }

    // Owner authorization
    const sender = options.senderNumber ? String(options.senderNumber).replace(/[^0-9]/g, '') : null;
    const owner = existing.ownerNumber ? String(existing.ownerNumber).replace(/[^0-9]/g, '') : null;
    if (sender && owner && sender !== owner && !options.isOwner) {
      return { success: false, error: 'Access Denied: Only the creator of this alias can unbind its custom domain.' };
    }

    const oldDomain = existing.customDomain;
    if (!oldDomain) {
      return { success: false, error: `Alias *${alias}* does not have a custom domain bound.` };
    }

    const updated = {
      ...existing,
      customDomain: null,
      customUrl: this.buildCustomUrl(alias, { customDomain: null }),
      dnsVerified: false,
      updatedAt: Date.now()
    };

    db.saveCustomDomain(alias, updated);
    logger.info(`[CustomDomainService] Unbound custom domain "${oldDomain}" from alias "${alias}"`);

    // Remove old domain from KV
    await this.deleteDomainFromCloudflareKv(oldDomain).catch(() => {});
    await this.syncToCloudflareKv(alias, updated).catch(() => {});

    return {
      success: true,
      data: updated,
      unboundDomain: oldDomain
    };
  }

  /**
   * Resolves an alias by custom hostname
   * @param {string} hostname 
   * @returns {object|null}
   */
  getAliasByHostname(hostname) {
    if (!hostname) return null;
    return db.getCustomDomainByHost(hostname);
  }

  /**
   * Retrieves alias configuration
   * @param {string} alias 
   * @returns {object|null}
   */
  getAlias(alias) {
    if (!alias) return null;
    return db.getCustomDomain(alias.toLowerCase().trim());
  }

  /**
   * Updates an existing alias configuration
   * @param {string} rawAlias 
   * @param {string} rawTargetUrl 
   * @param {object} options 
   * @returns {{ success: boolean, data?: object, error?: string }}
   */
  async updateAlias(rawAlias, rawTargetUrl, options = {}) {
    const aliasCheck = this.validateAlias(rawAlias);
    if (!aliasCheck.valid) {
      return { success: false, error: aliasCheck.error };
    }

    const alias = aliasCheck.alias;
    const existing = db.getCustomDomain(alias);
    if (!existing) {
      return { success: false, error: `Custom alias *${alias}* does not exist.` };
    }

    let updatedTarget = existing.targetUrl;
    let targetHost = existing.targetHost;

    if (rawTargetUrl) {
      const urlCheck = this.validateUrl(rawTargetUrl);
      if (!urlCheck.valid) {
        return { success: false, error: urlCheck.error };
      }
      updatedTarget = urlCheck.url;
      targetHost = urlCheck.hostname;
    }

    const mode = options.mode ? (options.mode.toLowerCase() === 'proxy' ? 'proxy' : 'redirect') : existing.mode;
    const updated = {
      ...existing,
      targetUrl: updatedTarget,
      targetHost,
      mode,
      customUrl: existing.customDomain ? `https://${existing.customDomain}` : this.buildCustomUrl(alias),
      updatedAt: Date.now()
    };

    db.saveCustomDomain(alias, updated);
    logger.info(`[CustomDomainService] Updated alias "${alias}" -> ${updatedTarget} (Mode: ${mode})`);

    // Synchronize update to Cloudflare Workers KV
    await this.syncToCloudflareKv(alias, updated).catch(() => {});

    return {
      success: true,
      data: updated
    };
  }

  /**
   * Deletes a custom alias
   * @param {string} alias 
   * @returns {boolean}
   */
  async deleteAlias(alias) {
    if (!alias) return false;
    const clean = alias.toLowerCase().trim();
    const existing = db.getCustomDomain(clean);
    const customDomain = existing?.customDomain;

    const removed = db.deleteCustomDomain(clean);
    if (removed) {
      logger.info(`[CustomDomainService] Deleted custom alias "${clean}"`);
      // Delete from Cloudflare Workers KV
      await this.deleteFromCloudflareKv(clean, customDomain).catch(() => {});
    }
    return removed;
  }

  /**
   * Synchronizes an alias configuration to Cloudflare Workers KV
   * Uses resilient dual-path sync (Cloudflare REST API + Direct Worker Edge Sync)
   * Supports both alias and custom hostname mappings
   * @param {string} alias 
   * @param {object} record 
   */
  async syncToCloudflareKv(alias, record, retries = 2) {
    if (!config.cloudflareApiToken || !config.cloudflareAccountId || !config.cloudflareKvId) {
      return false;
    }

    const cleanAlias = alias.toLowerCase().trim();
    const payload = JSON.stringify({
      targetUrl: record.targetUrl,
      mode: record.mode || 'redirect',
      statusCode: record.statusCode || 302,
      alias: cleanAlias,
      customDomain: record.customDomain || null
    });

    const keysToSync = [cleanAlias];
    if (record.customDomain) {
      const cleanDom = record.customDomain.toLowerCase().trim();
      keysToSync.push(`host:${cleanDom}`);
      keysToSync.push(cleanDom);
    }

    // Path 1: Cloudflare REST API v4 (with retry)
    for (const key of keysToSync) {
      for (let attempt = 1; attempt <= retries; attempt++) {
        try {
          const endpoint = `https://api.cloudflare.com/client/v4/accounts/${config.cloudflareAccountId}/storage/kv/namespaces/${config.cloudflareKvId}/values/${encodeURIComponent(key)}`;
          await axios.put(endpoint, payload, {
            headers: {
              'Authorization': `Bearer ${config.cloudflareApiToken}`,
              'Content-Type': 'application/json'
            },
            timeout: 10000
          });
          logger.info(`[CustomDomainService] Synced key "${key}" to Cloudflare Edge KV (via REST API)`);
          break;
        } catch (err) {
          if (attempt === retries) {
            logger.warn(`[CustomDomainService] REST API KV sync note for "${key}": ${err.message}`);
          } else {
            await new Promise(r => setTimeout(r, 300));
          }
        }
      }
    }

    // Path 2: Direct Worker Edge Sync API (/api/sync)
    try {
      const workerDomain = config.cloudflareWorkerSubdomain || `${config.cloudflareWorkerName}.khanmd.workers.dev`;
      const edgeEndpoint = `https://${workerDomain}/api/sync`;
      await axios.post(edgeEndpoint, {
        alias: cleanAlias,
        targetUrl: record.targetUrl,
        mode: record.mode || 'redirect',
        statusCode: record.statusCode || 302,
        customDomain: record.customDomain || null
      }, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 8000
      });
      logger.info(`[CustomDomainService] Synced alias "${cleanAlias}" directly to Worker Edge (/api/sync)`);
    } catch (edgeErr) {
      logger.warn(`[CustomDomainService] Edge direct sync note for "${cleanAlias}": ${edgeErr.message}`);
    }

    return true;
  }

  /**
   * Deletes an alias configuration and its custom hostname from Cloudflare Workers KV
   * @param {string} alias 
   * @param {string|null} customDomain
   */
  async deleteFromCloudflareKv(alias, customDomain = null) {
    if (!config.cloudflareApiToken || !config.cloudflareAccountId || !config.cloudflareKvId) {
      return false;
    }

    const cleanAlias = alias.toLowerCase().trim();
    const keysToDelete = [cleanAlias];
    if (customDomain) {
      const cleanDom = customDomain.toLowerCase().trim();
      keysToDelete.push(`host:${cleanDom}`);
      keysToDelete.push(cleanDom);
    }

    for (const key of keysToDelete) {
      try {
        const endpoint = `https://api.cloudflare.com/client/v4/accounts/${config.cloudflareAccountId}/storage/kv/namespaces/${config.cloudflareKvId}/values/${encodeURIComponent(key)}`;
        await axios.delete(endpoint, {
          headers: {
            'Authorization': `Bearer ${config.cloudflareApiToken}`
          },
          timeout: 8000
        });
        logger.info(`[CustomDomainService] Deleted key "${key}" from Cloudflare Edge KV`);
      } catch (err) {
        logger.warn(`[CustomDomainService] KV delete note for "${key}": ${err.message}`);
      }
    }
    return true;
  }

  /**
   * Deletes a custom hostname mapping from Cloudflare Workers KV
   * @param {string} domain 
   */
  async deleteDomainFromCloudflareKv(domain) {
    if (!config.cloudflareApiToken || !config.cloudflareAccountId || !config.cloudflareKvId || !domain) {
      return false;
    }
    const cleanDom = domain.toLowerCase().trim();
    const keys = [`host:${cleanDom}`, cleanDom];
    for (const key of keys) {
      try {
        const endpoint = `https://api.cloudflare.com/client/v4/accounts/${config.cloudflareAccountId}/storage/kv/namespaces/${config.cloudflareKvId}/values/${encodeURIComponent(key)}`;
        await axios.delete(endpoint, {
          headers: {
            'Authorization': `Bearer ${config.cloudflareApiToken}`
          },
          timeout: 8000
        });
        logger.info(`[CustomDomainService] Deleted host key "${key}" from Cloudflare Edge KV`);
      } catch (err) {}
    }
    return true;
  }

  /**
   * Synchronizes all stored aliases and custom hostnames to Cloudflare KV in one atomic bulk batch
   */
  async syncAllAliasesToKv() {
    if (!config.cloudflareApiToken || !config.cloudflareAccountId || !config.cloudflareKvId) {
      return;
    }
    try {
      const all = this.listAliases();
      if (all.length === 0) return;

      const bulkPayload = [];
      for (const item of all) {
        const val = JSON.stringify({
          targetUrl: item.targetUrl,
          mode: item.mode || 'redirect',
          statusCode: item.statusCode || 302,
          alias: item.alias.toLowerCase().trim(),
          customDomain: item.customDomain || null
        });
        bulkPayload.push({ key: item.alias.toLowerCase().trim(), value: val });
        if (item.customDomain) {
          const dom = item.customDomain.toLowerCase().trim();
          bulkPayload.push({ key: `host:${dom}`, value: val });
          bulkPayload.push({ key: dom, value: val });
        }
      }

      // Method 1: Cloudflare KV Bulk Write API (Ultra-fast single request)
      const bulkEndpoint = `https://api.cloudflare.com/client/v4/accounts/${config.cloudflareAccountId}/storage/kv/namespaces/${config.cloudflareKvId}/bulk`;
      const res = await axios.put(bulkEndpoint, bulkPayload, {
        headers: {
          'Authorization': `Bearer ${config.cloudflareApiToken}`,
          'Content-Type': 'application/json'
        },
        timeout: 12000
      });

      if (res.status === 200 && res.data && res.data.success) {
        logger.info(`[CustomDomainService] Synchronized ${bulkPayload.length} custom links/hostnames to Cloudflare Edge KV (Bulk).`);
        return;
      }
    } catch (e) {
      logger.warn(`[CustomDomainService] Bulk KV sync note: ${e.message}`);
    }

    // Method 2: Worker Edge direct bulk sync fallback
    try {
      const all = this.listAliases();
      const workerDomain = config.cloudflareWorkerSubdomain || `${config.cloudflareWorkerName}.khanmd.workers.dev`;
      await axios.post(`https://${workerDomain}/api/sync`, {
        bulk: true,
        items: all.map(item => ({
          alias: item.alias.toLowerCase().trim(),
          targetUrl: item.targetUrl,
          mode: item.mode || 'redirect',
          statusCode: item.statusCode || 302,
          customDomain: item.customDomain || null
        }))
      }, { timeout: 10000 });
      logger.info(`[CustomDomainService] Edge bulk sync completed for ${all.length} custom links.`);
    } catch (err) {}
  }

  /**
   * Lists all custom aliases
   * @param {string} ownerNumber 
   * @returns {Array<object>}
   */
  listAliases(ownerNumber = null) {
    return db.getAllCustomDomains(ownerNumber);
  }

  /**
   * Configures active domain for custom link generation
   * @param {string} domain 
   * @returns {{ success: boolean, domain?: string, error?: string }}
   */
  setActiveDomain(domain) {
    if (!domain || typeof domain !== 'string') {
      return { success: false, error: 'Domain name is required. Example: links.moazzam.com' };
    }

    const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (clean.length < 3 || clean.includes(' ') || clean.includes('/')) {
      return { success: false, error: 'Invalid domain syntax. Must be a valid hostname or workers.dev subdomain.' };
    }

    db.addConfiguredDomain(clean);
    db.setDomainConfig({ activeDomain: clean });
    logger.info(`[CustomDomainService] Active domain set to: ${clean}`);

    return { success: true, domain: clean };
  }

  /**
   * Returns domain configuration summary
   * @returns {object}
   */
  getDomainStatus() {
    const activeDomain = this.getActiveDomain();
    const dbConfig = db.getDomainConfig();
    const domains = Array.from(new Set([
      ...(dbConfig.domains || []),
      ...(config.customDomain ? [config.customDomain] : []),
      ...(config.cloudflareWorkerSubdomain ? [config.cloudflareWorkerSubdomain] : [])
    ])).filter(Boolean);

    const isCloudflareConfigured = Boolean(config.cloudflareApiToken && config.cloudflareAccountId);
    const workerSubdomain = config.cloudflareWorkerSubdomain || (activeDomain.includes('.workers.dev') ? activeDomain : `${config.cloudflareWorkerName}.khanmd.workers.dev`);

    return {
      activeDomain,
      domains,
      isCloudflareConfigured,
      workerSubdomain,
      workerName: config.cloudflareWorkerName,
      totalAliases: this.listAliases().length
    };
  }

  /**
   * Executes HTTP reverse proxy or redirect for incoming web server requests
   * @param {import('express').Request} req 
   * @param {import('express').Response} res 
   * @param {string} alias 
   * @param {string} extraPath
   */
  async handleHttpRequest(req, res, alias, extraPath = '') {
    const cleanAlias = (alias || '').toLowerCase().trim();
    const record = this.getAlias(cleanAlias);

    if (!record || !record.active) {
      return res.status(404).send(this.renderNotFoundPage(cleanAlias));
    }

    // Increment request analytics
    db.incrementCustomDomainVisits(cleanAlias);

    // Build target destination with incoming query parameters preserved
    let targetUrlObj;
    try {
      targetUrlObj = new URL(record.targetUrl);
    } catch (e) {
      return res.status(500).send(this.renderErrorPage('Invalid Destination Configuration', 'The target destination URL is invalid.'));
    }

    // Append extra path if matched via custom hostname
    if (extraPath && extraPath !== '/' && extraPath !== '') {
      const cleanExtra = extraPath.replace(/^\/+/, '');
      targetUrlObj.pathname = targetUrlObj.pathname.replace(/\/+$/, '') + '/' + cleanExtra;
    }

    // Append incoming query params
    for (const [key, val] of Object.entries(req.query || {})) {
      targetUrlObj.searchParams.set(key, val);
    }
    const finalDestination = targetUrlObj.toString();

    // MODE 1: REDIRECT
    if (record.mode === 'redirect') {
      const code = record.statusCode || 302;
      res.set('Location', finalDestination);
      res.set('Refresh', `0; url=${finalDestination}`);
      return res.redirect(code, finalDestination);
    }

    // MODE 2: TRANSPARENT REVERSE PROXY
    if (record.mode === 'proxy') {
      try {
        const upstreamHeaders = { ...req.headers };

        // Strip hop-by-hop headers
        for (const h of Object.keys(upstreamHeaders)) {
          if (HOP_BY_HOP_HEADERS.has(h.toLowerCase())) {
            delete upstreamHeaders[h];
          }
        }

        upstreamHeaders.host = targetUrlObj.host;
        upstreamHeaders['x-forwarded-host'] = req.headers.host || req.hostname;
        upstreamHeaders['x-forwarded-proto'] = req.protocol || 'http';
        upstreamHeaders['x-proxied-by'] = 'KHAN-MD-Reverse-Proxy';

        const response = await axios({
          method: req.method,
          url: finalDestination,
          headers: upstreamHeaders,
          data: (req.method !== 'GET' && req.method !== 'HEAD') ? req.body : undefined,
          responseType: 'stream',
          validateStatus: () => true, // Pass through all status codes
          timeout: 10000
        });

        // Set response headers
        for (const [key, val] of Object.entries(response.headers)) {
          if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
            res.set(key, val);
          }
        }
        res.set('X-Proxied-By', 'KHAN-MD-Reverse-Proxy');
        res.status(response.status);

        return response.data.pipe(res);
      } catch (proxyErr) {
        logger.error(`[CustomDomainService] Proxy upstream error for ${cleanAlias} -> ${finalDestination}: ${proxyErr.message}`);
        return res.status(502).send(this.renderErrorPage(
          'Destination Server Offline',
          `Failed to proxy request to target host: <strong>${targetUrlObj.hostname}</strong>. The server is unreachable or timed out.`,
          502
        ));
      }
    }

    return res.redirect(302, finalDestination);
  }

  // --- HTML INTERSTITIAL RENDERERS ---

  renderNotFoundPage(alias) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD // 404 Custom Link Not Found</title>
  <style>
    body { background: #070b14; color: #e6f1ff; font-family: monospace; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: rgba(13, 21, 38, 0.95); border: 1px solid rgba(0, 240, 255, 0.3); border-radius: 12px; padding: 30px; max-width: 480px; text-align: center; box-shadow: 0 0 20px rgba(0, 240, 255, 0.15); }
    h1 { color: #ff3366; font-size: 28px; margin: 0 0 10px; }
    p { color: #8892b0; font-size: 14px; line-height: 1.6; margin-bottom: 20px; }
    .footer { border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 14px; font-size: 11px; color: #8892b0; }
    .footer strong { color: #00ff66; }
  </style>
</head>
<body>
  <div class="card">
    <h1>404 // ALIAS NOT FOUND</h1>
    <p>The custom link alias <strong>"${alias || 'unknown'}"</strong> is not configured or has been deleted.</p>
    <div class="footer">KHAN MD • POWERED BY <strong>MOAZZAM</strong></div>
  </div>
</body>
</html>`;
  }

  renderUnlinkedDomainPage(hostname) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD // Custom Hostname Unlinked</title>
  <style>
    body { background: #070b14; color: #e6f1ff; font-family: monospace; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: rgba(13, 21, 38, 0.95); border: 1px solid rgba(0, 240, 255, 0.3); border-radius: 12px; padding: 30px; max-width: 480px; text-align: center; box-shadow: 0 0 20px rgba(0, 240, 255, 0.15); }
    h1 { color: #ff3366; font-size: 24px; margin: 0 0 10px; }
    p { color: #8892b0; font-size: 14px; line-height: 1.6; margin-bottom: 20px; }
    code { background: rgba(0, 240, 255, 0.1); color: #00f0ff; padding: 2px 6px; border-radius: 4px; }
    .footer { border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 14px; font-size: 11px; color: #8892b0; }
    .footer strong { color: #00ff66; }
  </style>
</head>
<body>
  <div class="card">
    <h1>404 // CUSTOM HOSTNAME UNLINKED</h1>
    <p>The domain <strong>"${hostname}"</strong> points to KHAN MD, but has not been bound to an alias yet. Run <code>.changedomain bind &lt;alias&gt; ${hostname}</code> in WhatsApp.</p>
    <div class="footer">KHAN MD • POWERED BY <strong>MOAZZAM</strong></div>
  </div>
</body>
</html>`;
  }

  renderErrorPage(title, message, code = 502) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD // ${code} ${title}</title>
  <style>
    body { background: #070b14; color: #e6f1ff; font-family: monospace; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: rgba(13, 21, 38, 0.95); border: 1px solid rgba(255, 51, 102, 0.4); border-radius: 12px; padding: 30px; max-width: 480px; text-align: center; box-shadow: 0 0 20px rgba(255, 51, 102, 0.2); }
    h1 { color: #ff3366; font-size: 26px; margin: 0 0 10px; }
    p { color: #8892b0; font-size: 14px; line-height: 1.6; margin-bottom: 20px; }
    .footer { border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 14px; font-size: 11px; color: #8892b0; }
    .footer strong { color: #00ff66; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${code} // ${title}</h1>
    <p>${message}</p>
    <div class="footer">KHAN MD • POWERED BY <strong>MOAZZAM</strong></div>
  </div>
</body>
</html>`;
  }

  // --- WHATSAPP CARD FORMATTERS ---

  /**
   * Formats successful custom alias creation card
   */
  formatCreatedCard(item) {
    const localIp = config.localIp || 'localhost';
    const port = config.port || 3000;
    const directLocalUrl = `http://${localIp}:${port}/d/${item.alias}`;
    const workerSubdomain = config.cloudflareWorkerSubdomain || 'go.khanmd.workers.dev';
    const workerEdgeUrl = `https://${workerSubdomain}/${item.alias}`;

    const lines = [
      '╭━━〔 KHAN MD — CUSTOM DOMAIN CREATED 〕━━╮',
      '┃',
      `┃ 🏷️ *Alias:* ${item.alias}`,
      `┃ 🔗 *Destination:* ${item.targetUrl}`,
      '┃'
    ];

    if (item.customDomain) {
      lines.push('┃ 👑 *Custom Hostname URL:*');
      lines.push(`┃ https://${item.customDomain}`);
      lines.push('┃');
      lines.push('┃ 🌐 *Cloudflare Edge Router (Backup):*');
      lines.push(`┃ ${workerEdgeUrl}`);
    } else {
      lines.push('┃ 🌐 *Generated Custom Link (Edge Router):*');
      lines.push(`┃ ${workerEdgeUrl}`);
    }

    if (item.publicComUrl) {
      lines.push('┃');
      lines.push('┃ ⚡ *Worldwide .COM Link (Instant Open):*');
      lines.push(`┃ ${item.publicComUrl}`);
    }

    if (!item.customUrl.includes(localIp) && !item.customUrl.includes('localhost')) {
      lines.push('┃');
      lines.push('┃ 📱 *Direct Local/LAN Link:*');
      lines.push(`┃ ${directLocalUrl}`);
    }

    lines.push('┃');
    lines.push(`┃ ⚙️ *Routing Mode:* ${item.mode.toUpperCase()}`);
    lines.push(`┃ 📡 *Active Edge Router:* ${workerSubdomain}`);
    lines.push('┃');

    if (!item.customDomain) {
      lines.push(`┃ 💡 *Want https://${item.alias}.dev format?*`);
      lines.push(`┃ Bind custom domain: *.changedomain bind ${item.alias} <yourdomain>*`);
      lines.push('┃');
    }

    if (item.isDefaultTarget) {
      lines.push('┃ 💡 *Tip:* Destination set to default.');
      lines.push(`┃ Update anytime: *.changedomain update ${item.alias} <URL>*`);
      lines.push('┃');
    }

    lines.push('┃ 🚀 *Features:*');
    lines.push('┃ • Real URL processing & redirection');
    lines.push('┃ • Cloudflare Workers Edge compatible');
    lines.push('┃ • Query parameters preserved (?utm_source, etc.)');
    lines.push('┃ • Free universal SSL/TLS encryption');
    lines.push('┃');
    lines.push(`┃ 📊 *Manage:* .changedomain view ${item.alias}`);
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats successful custom domain binding card
   */
  formatBoundCard(item, dnsCheck) {
    const workerSubdomain = config.cloudflareWorkerSubdomain || `${config.cloudflareWorkerName}.khanmd.workers.dev`;
    const lines = [
      '╭━━〔 KHAN MD — CUSTOM DOMAIN BOUND 〕━━╮',
      '┃',
      `┃ 🏷️ *Alias:* ${item.alias}`,
      `┃ 👑 *Custom Hostname URL:*`,
      `┃ https://${item.customDomain}`,
      '┃',
      `┃ 🎯 *Destination:* ${item.targetUrl}`,
      `┃ 🌐 *Edge Backup:* https://${workerSubdomain}/${item.alias}`,
      '┃'
    ];

    if (dnsCheck && dnsCheck.verified) {
      lines.push('┃ 🚦 *DNS Status:* VERIFIED ✅');
      lines.push('┃ SSL/TLS certificate will auto-provision on Cloudflare Edge.');
    } else {
      lines.push('┃ 🚦 *DNS Status:* PENDING SETUP ⚠️');
      lines.push('┃ 📌 *Required DNS Configuration at your Domain Registrar:*');
      lines.push(`┃ Type:   CNAME`);
      lines.push(`┃ Name:   ${item.customDomain}`);
      lines.push(`┃ Target: ${workerSubdomain}`);
      lines.push('┃ Proxy:  Proxied (Orange Cloud) on Cloudflare');
      lines.push('┃');
      lines.push('┃ Once configured, test verification:');
      lines.push(`┃ *.changedomain verify ${item.customDomain}*`);
    }

    lines.push('┃');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats domain unbinding card
   */
  formatUnboundCard(alias, oldDomain) {
    return [
      '╭━━〔 KHAN MD — DOMAIN UNBOUND 〕━━╮',
      '┃',
      `┃ 🏷️ *Alias:* ${alias}`,
      `┃ 🔗 *Unbound Domain:* ${oldDomain}`,
      '┃ The custom hostname mapping has been removed.',
      '┃ Alias reverted to default Cloudflare Worker routing.',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats domain verification card
   */
  formatVerifyCard(domain, dnsResult) {
    const workerSubdomain = config.cloudflareWorkerSubdomain || `${config.cloudflareWorkerName}.khanmd.workers.dev`;
    const lines = [
      '╭━━〔 KHAN MD — DOMAIN DNS & SSL STATUS 〕━━╮',
      '┃',
      `┃ 🌐 *Domain:* ${domain}`,
      '┃'
    ];

    if (dnsResult.verified) {
      lines.push('┃ 🚦 *DNS Verification:* SUCCESSFUL 🟢');
      lines.push(`┃ 📡 *Routing Type:* ${dnsResult.type || 'CNAME'}`);
      lines.push(`┃ 🔒 *SSL/TLS Status:* Cloudflare Universal SSL Ready`);
      lines.push('┃ Your custom domain is active and ready to handle traffic.');
    } else {
      lines.push('┃ 🚦 *DNS Verification:* NOT RESOLVED 🔴');
      lines.push('┃');
      lines.push('┃ 📌 *DNS Setup Required at your Domain Registrar:*');
      lines.push(`┃ Type:   CNAME`);
      lines.push(`┃ Name:   ${domain}`);
      lines.push(`┃ Target: ${workerSubdomain}`);
      lines.push('┃ Proxy:  Proxied (Orange Cloud) on Cloudflare');
      lines.push('┃');
      lines.push('┃ ⚠️ *Note:* DNS propagation can take 2-15 minutes.');
    }

    lines.push('┃');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats list of configured custom links
   */
  formatListCard(list = []) {
    const lines = [
      '╭━━〔 KHAN MD — CONFIGURED CUSTOM LINKS 〕━━╮',
      '┃',
      `┃ 📂 *Total Configured Links:* ${list.length}`,
      '┃'
    ];

    if (list.length === 0) {
      lines.push('┃ _No custom link configurations found._');
      lines.push('┃');
      lines.push('┃ 💡 *Create your first custom link:*');
      lines.push('┃ *.changedomain create <alias> <targetURL>*');
      lines.push('┃ Example: *.changedomain create moazzam https://github.com*');
      lines.push('┃');
      lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
      lines.push('');
      lines.push('> KHAN MD');
      lines.push('> Developer: MOAZZAM');
      return lines.join('\n');
    }

    list.forEach((item, idx) => {
      lines.push(`┃ ───〔 LINK ${idx + 1}: ${item.alias} 〕───`);
      lines.push(`┃ 🌐 *URL:* ${item.customUrl}`);
      if (item.customDomain) {
        lines.push(`┃ 👑 *Custom Hostname:* https://${item.customDomain}`);
      }
      const localIp = config.localIp || 'localhost';
      const port = config.port || 3000;
      if (!item.customUrl.includes(localIp) && !item.customUrl.includes('localhost')) {
        lines.push(`┃ 📱 *Direct:* http://${localIp}:${port}/d/${item.alias}`);
      }
      lines.push(`┃ 🎯 *Destination:* ${item.targetUrl}`);
      lines.push(`┃ ⚙️ *Mode:* ${item.mode.toUpperCase()} • 👁️ *Visits:* ${item.visitsCount || 0}`);
      lines.push('┃');
    });

    lines.push('┃ 💡 *.changedomain bind <alias> <domain>* — Link custom domain');
    lines.push('┃ 💡 *.changedomain update <alias> <url>* — Modify link');
    lines.push('┃ 💡 *.changedomain delete <alias>* — Delete configuration');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats alias deletion card
   */
  formatDeletedCard(alias) {
    return [
      '╭━━〔 KHAN MD — CUSTOM DOMAIN DELETED 〕━━╮',
      '┃',
      '┃ 🗑️ *Custom Link Configuration Removed:*',
      `┃ Successfully deleted alias: *${alias}*`,
      '┃ The custom URL and routing rule have been purged.',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats alias update confirmation card
   */
  formatUpdatedCard(item) {
    return [
      '╭━━〔 KHAN MD — CUSTOM DOMAIN UPDATED 〕━━╮',
      '┃',
      `┃ 🏷️ *Alias:* ${item.alias}`,
      `┃ 🎯 *New Destination:* ${item.targetUrl}`,
      `┃ 🌐 *Custom Link:* ${item.customUrl}`,
      `┃ ⚙️ *Routing Mode:* ${item.mode.toUpperCase()}`,
      '┃',
      '┃ ✅ Changes are active immediately across all nodes!',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats single alias details card
   */
  formatViewCard(item) {
    const createdDate = new Date(item.createdAt).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const workerSubdomain = config.cloudflareWorkerSubdomain || 'go.khanmd.workers.dev';
    const workerUrl = `https://${workerSubdomain}/${item.alias}`;

    const lines = [
      '╭━━〔 KHAN MD — CUSTOM DOMAIN DETAILS 〕━━╮',
      '┃',
      `┃ 🏷️ *Alias:* ${item.alias}`,
      `┃ 🎯 *Destination:* ${item.targetUrl}`,
      '┃'
    ];

    if (item.customDomain) {
      lines.push(`┃ 👑 *Custom Hostname:* https://${item.customDomain}`);
      lines.push(`┃ 🚦 *DNS Verified:* ${item.dnsVerified ? 'YES 🟢' : 'PENDING 🟡'}`);
    }

    lines.push(`┃ 🌐 *Edge URL:* ${workerUrl}`);
    if (item.publicComUrl) {
      lines.push(`┃ ⚡ *Short Link:* ${item.publicComUrl}`);
    }
    lines.push(`┃ ⚙️ *Mode:* ${item.mode.toUpperCase()}`);
    lines.push(`┃ 📅 *Created:* ${createdDate}`);
    lines.push(`┃ 👁️ *Total Requests Handled:* ${item.visitsCount || 0}`);
    lines.push(`┃ 🚦 *Status:* ${item.active ? 'ACTIVE 🟢' : 'DISABLED 🔴'}`);
    lines.push('┃');

    if (item.customDomain) {
      lines.push(`┃ 💡 *.changedomain unbind ${item.alias}* — Remove custom domain`);
    } else {
      lines.push(`┃ 💡 *.changedomain bind ${item.alias} <domain>* — Link custom domain`);
    }
    lines.push(`┃ 💡 *.changedomain update ${item.alias} <newUrl>*`);
    lines.push(`┃ 💡 *.changedomain delete ${item.alias}*`);
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats domains configuration card
   */
  formatDomainsCard(status) {
    const lines = [
      '╭━━〔 KHAN MD — DOMAIN INFRASTRUCTURE 〕━━╮',
      '┃',
      `┃ 📡 *Active Domain:* ${status.activeDomain}`,
      `┃ 🌐 *Cloudflare Subdomain:* ${status.workerSubdomain}`,
      `┃ ⚡ *Cloudflare Status:* ${status.isCloudflareConfigured ? 'CONNECTED 🟢' : 'STANDALONE MODE ⚪'}`,
      `┃ 📦 *Worker Script:* ${status.workerName}`,
      `┃ 🗂️ *Active Custom Links:* ${status.totalAliases}`,
      '┃',
      '┃ ───〔 CONFIGURED DOMAINS 〕───'
    ];

    if (status.domains.length === 0) {
      lines.push('┃ _No external custom domains added._');
    } else {
      status.domains.forEach(d => {
        const marker = d === status.activeDomain ? '★ (Active)' : '✦';
        lines.push(`┃ ${marker} ${d}`);
      });
    }

    lines.push('┃');
    lines.push('┃ 💡 *Set Active Domain:*');
    lines.push('┃ *.changedomain setdomain <domain>*');
    lines.push('┃ Example: *.changedomain setdomain links.moazzam.com*');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats command help documentation card
   */
  formatHelpCard() {
    return [
      '╭━━〔 KHAN MD — CUSTOM DOMAIN HELP 〕━━╮',
      '┃',
      '┃ 💻 *Advanced Custom Domain & Edge System*',
      '┃ *Developer:* MOAZZAM',
      '┃',
      '┃ ✦ *.changedomain create <alias> [url] [mode]*',
      '┃   Create a new custom URL alias.',
      '┃   Modes: redirect (default) or proxy (reverse-proxy).',
      '┃   Example: *.changedomain create shanks https://github.com*',
      '┃',
      '┃ ✦ *.changedomain bind <alias> <customDomain>*',
      '┃   Bind a clean custom hostname (e.g. shanks.dev).',
      '┃   Example: *.changedomain bind shanks shanks.dev*',
      '┃',
      '┃ ✦ *.changedomain unbind <alias>*',
      '┃   Unbind custom hostname from alias.',
      '┃   Example: *.changedomain unbind shanks*',
      '┃',
      '┃ ✦ *.changedomain verify <domain>*',
      '┃   Check live DNS and SSL status for any domain.',
      '┃   Example: *.changedomain verify shanks.dev*',
      '┃',
      '┃ ✦ *.changedomain list*',
      '┃   Display all active custom link configurations.',
      '┃',
      '┃ ✦ *.changedomain view <alias>*',
      '┃   View configuration & visit analytics for an alias.',
      '┃   Example: *.changedomain view shanks*',
      '┃',
      '┃ ✦ *.changedomain update <alias> <url> [mode]*',
      '┃   Update target destination or mode of an alias.',
      '┃   Example: *.changedomain update shanks https://google.com*',
      '┃',
      '┃ ✦ *.changedomain delete <alias>*',
      '┃   Delete a custom link configuration.',
      '┃   Example: *.changedomain delete shanks*',
      '┃',
      '┃ ✦ *.changedomain domains*',
      '┃   View active domain & Cloudflare Worker integration.',
      '┃',
      '┃ ✦ *.changedomain setdomain <domain>*',
      '┃   Set the active parent domain for custom links.',
      '┃   Example: *.changedomain setdomain moazzam.dev*',
      '┃',
      '┃ ✦ *.changedomain help*',
      '┃   Show this documentation card.',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }
}

module.exports = new CustomDomainService();
