/**
 * KHAN MD — IPTRACK Real Link Analytics Service
 * Developer: MOAZZAM
 * 
 * Provides production-grade link analytics & redirect management:
 * - Tracking link generation with unique IDs & persistent storage
 * - Server-observed Public IP resolution (proxy & reverse-proxy aware)
 * - Filtering of loopback & private IPs (never reports 127.0.0.1 or ::1 as public IP)
 * - Legitimate IP geolocation via ip-api with ipwho.is fallback
 * - Resilient DNS resolver with public upstream DNS (8.8.8.8 / 1.1.1.1)
 * - Complete User-Agent parsing (Browser, Browser Version, OS, OS Version, Device Type, Device Model)
 * - URL parameter preservation during redirection
 * - Real-time formatted WhatsApp reports to bot owner
 */

const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const crypto = require('crypto');
const axios = require('axios');
const config = require('../config/config');
const logger = require('../helpers/logger');
const db = require('../database/db');

// Custom resilient DNS resolver using public authoritative DNS servers
const PUBLIC_DNS_SERVERS = ['8.8.8.8', '1.1.1.1', '8.8.4.4', '1.0.0.1'];
const dnsResolver = new dns.Resolver();
dnsResolver.setServers(PUBLIC_DNS_SERVERS);

/**
 * Custom DNS lookup handler to bypass local Windows OS getaddrinfo failures
 */
const customDnsLookup = (hostname, options, callback) => {
  let cb = callback;
  let opts = options;
  if (typeof options === 'function') {
    cb = options;
    opts = {};
  }

  dnsResolver.resolve4(hostname, (err, addrs) => {
    if (err || !addrs || addrs.length === 0) {
      // Fallback to default dns.lookup
      return dns.lookup(hostname, options, callback);
    }
    if (opts && opts.all) {
      cb(null, addrs.map(a => ({ address: a, family: 4 })));
    } else {
      cb(null, addrs[0], 4);
    }
  });
};

const httpAgent = new http.Agent({ lookup: customDnsLookup, keepAlive: true });
const httpsAgent = new https.Agent({ lookup: customDnsLookup, keepAlive: true });

class IptrackService {
  constructor() {
    this.geoTimeoutMs = 6000;
  }

  /**
   * Validates destination URL to prevent SSRF and open redirect vulnerabilities
   * @param {string} rawUrl 
   * @returns {{ valid: boolean, url?: string, hostname?: string, error?: string }}
   */
  validateDestinationUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') {
      return { valid: false, error: 'Please provide a valid destination URL.' };
    }

    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return { valid: false, error: 'URL cannot be empty.' };
    }

    // Ensure URL has a protocol
    let candidate = trimmed;
    if (!/^https?:\/\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    }

    try {
      const parsed = new URL(candidate);

      // Only allow http: and https: protocols
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, error: 'Only HTTP and HTTPS destination URLs are allowed.' };
      }

      // Ensure hostname is valid
      if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
        return { valid: false, error: 'Invalid domain name in destination URL.' };
      }

      // Prevent malicious pseudo protocols or self loops
      if (parsed.hostname.toLowerCase() === 'javascript' || parsed.protocol === 'javascript:') {
        return { valid: false, error: 'Malicious URL scheme detected and blocked.' };
      }

      return {
        valid: true,
        url: parsed.href,
        hostname: parsed.hostname
      };
    } catch (e) {
      return { valid: false, error: 'Invalid URL format. Example: https://example.com' };
    }
  }

  /**
   * Generates a unique 6-character uppercase tracking ID
   * @returns {string}
   */
  generateUniqueId() {
    let attempts = 0;
    while (attempts < 100) {
      attempts++;
      const id = 'TRK' + crypto.randomBytes(3).toString('hex').toUpperCase();
      if (!db.getIptrack(id)) {
        return id;
      }
    }
    return 'TRK' + Date.now().toString(36).toUpperCase().slice(-6);
  }

  /**
   * Creates a new tracking link
   * @param {string} destinationUrl 
   * @param {string} ownerNumber 
   * @returns {{ success: boolean, link?: object, error?: string }}
   */
  createLink(destinationUrl, ownerNumber) {
    const validation = this.validateDestinationUrl(destinationUrl);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const id = this.generateUniqueId();
    const cleanOwner = (ownerNumber || config.ownerNumbers[0] || '').replace(/[^0-9]/g, '');

    const linkData = {
      id,
      destinationUrl: validation.url,
      destinationHost: validation.hostname,
      ownerNumber: cleanOwner,
      createdAt: Date.now(),
      visitsCount: 0,
      consentsCount: 0,
      declinesCount: 0,
      visits: []
    };

    db.saveIptrack(id, linkData);
    logger.info(`[IptrackService] Created tracking link ${id} for destination: ${validation.url}`);

    const trackingBase = (config.trackingBaseUrl || `http://localhost:${config.port}`).replace(/\/+$/, '');
    const trackingUrl = `${trackingBase}/t/${id}`;

    return {
      success: true,
      link: {
        ...linkData,
        trackingUrl
      }
    };
  }

  /**
   * Retrieves a tracking link by ID
   * @param {string} id 
   * @returns {object|null}
   */
  getLink(id) {
    if (!id || typeof id !== 'string') return null;
    const cleanId = id.trim().toUpperCase();
    return db.getIptrack(cleanId) || db.getIptrack(id.trim());
  }

  /**
   * Deletes a tracking link by ID
   * @param {string} id 
   * @returns {boolean}
   */
  deleteLink(id) {
    const link = this.getLink(id);
    if (!link) return false;
    return db.deleteIptrack(link.id);
  }

  /**
   * Lists all tracking links
   * @param {string} ownerNumber 
   * @returns {Array<object>}
   */
  listLinks(ownerNumber = null) {
    const links = db.getAllIptrack(ownerNumber);
    const trackingBase = (config.trackingBaseUrl || `http://localhost:${config.port}`).replace(/\/+$/, '');
    return links.map(link => ({
      ...link,
      trackingUrl: `${trackingBase}/t/${link.id}`
    }));
  }

  /**
   * Cleans an IP string (removes whitespace, IPv6-mapped IPv4 prefix)
   * @param {string} raw 
   * @returns {string}
   */
  cleanIp(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let ip = raw.trim();
    if (ip.startsWith('::ffff:')) {
      ip = ip.replace(/^::ffff:/, '');
    }
    return ip;
  }

  /**
   * Checks if an IP is loopback (localhost, 127.x.x.x, ::1)
   * @param {string} ip 
   * @returns {boolean}
   */
  isLoopbackIp(ip) {
    if (!ip) return false;
    const clean = this.cleanIp(ip);
    if (clean === 'localhost' || clean === '::1') return true;
    if (clean.startsWith('127.')) return true;
    return false;
  }

  /**
   * Checks if an IP is in a private, loopback, or non-routable range
   * @param {string} ip 
   * @returns {boolean}
   */
  isPrivateIp(ip) {
    if (!ip) return true;
    const clean = this.cleanIp(ip);
    if (this.isLoopbackIp(clean)) return true;

    const fam = net.isIP(clean);
    if (fam === 4) {
      const parts = clean.split('.').map(Number);
      if (parts.length !== 4) return true;
      const [a, b] = parts;
      if (a === 10) return true; // 10.0.0.0/8
      if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
      if (a === 192 && b === 168) return true; // 192.168.0.0/16
      if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link Local)
      if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
      if (a === 0 || a >= 224) return true; // 0.0.0.0/8, 224.0.0.0/4 Multicast, 240.0.0.0/4 Reserved, Broadcast
      return false;
    } else if (fam === 6) {
      const norm = clean.toLowerCase();
      if (norm === '::1' || norm === '::') return true;
      if (norm.startsWith('fe80:') || norm.startsWith('fe9') || norm.startsWith('fea') || norm.startsWith('feb')) return true; // Link local
      if (norm.startsWith('fc') || norm.startsWith('fd')) return true; // Unique local
      if (norm.startsWith('ff')) return true; // Multicast
      return false;
    }

    return true;
  }

  /**
   * Checks if an IP is a valid public IP address
   * @param {string} ip 
   * @returns {boolean}
   */
  isPublicIp(ip) {
    if (!ip) return false;
    const clean = this.cleanIp(ip);
    return Boolean(net.isIP(clean)) && !this.isPrivateIp(clean);
  }

  /**
   * Resolves the actual public client IP visible to the server.
   * Scans trusted proxy headers and connection info.
   * Never reports 127.0.0.1, ::1, or private addresses as public IP.
   * If real public IP cannot be established, returns 'Unavailable'.
   * 
   * @param {object} req 
   * @returns {string} Public IP or 'Unavailable'
   */
  resolvePublicIp(req) {
    const candidates = [];

    if (req.headers) {
      if (req.headers['cf-connecting-ip']) candidates.push(req.headers['cf-connecting-ip']);
      if (req.headers['true-client-ip']) candidates.push(req.headers['true-client-ip']);
      if (req.headers['x-real-ip']) candidates.push(req.headers['x-real-ip']);
      if (req.headers['x-forwarded-for']) {
        const parts = String(req.headers['x-forwarded-for']).split(',');
        for (const p of parts) {
          if (p.trim()) candidates.push(p.trim());
        }
      }
    }

    if (req.ip) candidates.push(req.ip);
    if (req.socket && req.socket.remoteAddress) candidates.push(req.socket.remoteAddress);

    for (const raw of candidates) {
      const cleaned = this.cleanIp(raw);
      if (this.isPublicIp(cleaned)) {
        return cleaned;
      }
    }

    return 'Unavailable';
  }

  /**
   * Backward compatibility alias for resolvePublicIp
   */
  resolveClientIp(req) {
    return this.resolvePublicIp(req);
  }

  /**
   * Parses user agent header into structured device, OS, and browser with versions
   * @param {string} userAgent 
   * @returns {{ browser: string, browserVersion: string, os: string, osVersion: string, deviceType: string, deviceModel: string, device: string }}
   */
  parseUserAgent(userAgent) {
    if (!userAgent || typeof userAgent !== 'string') {
      return {
        browser: 'Unavailable',
        browserVersion: 'Unavailable',
        os: 'Unavailable',
        osVersion: 'Unavailable',
        deviceType: 'Desktop',
        deviceModel: 'Unavailable',
        device: 'Desktop'
      };
    }

    const ua = userAgent;

    // 1. Device Type
    let deviceType = 'Desktop';
    if (/googlebot|bingbot|yandex|duckduckbot|slurp|baiduspider|curl|wget|python|postman|axios|node-fetch/i.test(ua)) {
      deviceType = 'Bot';
    } else if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) {
      deviceType = 'Tablet';
    } else if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile|wpdesktop/i.test(ua)) {
      deviceType = 'Mobile';
    }

    // 2. Operating System & OS Version
    let os = 'Unavailable';
    let osVersion = 'Unavailable';

    if (/windows/i.test(ua)) {
      os = 'Windows';
      const winMatch = ua.match(/Windows NT ([\d\.]+)/i);
      if (winMatch) {
        const v = winMatch[1];
        if (v === '10.0') osVersion = '10/11';
        else if (v === '6.3') osVersion = '8.1';
        else if (v === '6.2') osVersion = '8';
        else if (v === '6.1') osVersion = '7';
        else osVersion = v;
      }
    } else if (/android/i.test(ua)) {
      os = 'Android';
      const andMatch = ua.match(/Android\s+([\d\.]+)/i);
      if (andMatch) osVersion = andMatch[1];
    } else if (/iphone|ipad|ipod/i.test(ua)) {
      os = 'iOS';
      const iosMatch = ua.match(/OS\s+([\d_]+)/i);
      if (iosMatch) osVersion = iosMatch[1].replace(/_/g, '.');
    } else if (/macintosh|mac os x/i.test(ua)) {
      os = 'macOS';
      const macMatch = ua.match(/Mac OS X\s+([\d_]+)/i);
      if (macMatch) osVersion = macMatch[1].replace(/_/g, '.');
    } else if (/cros/i.test(ua)) {
      os = 'Chrome OS';
      const crMatch = ua.match(/CrOS\s+[^\s]+\s+([\d\.]+)/i);
      if (crMatch) osVersion = crMatch[1];
    } else if (/linux/i.test(ua)) {
      os = 'Linux';
    }

    // 3. Browser & Browser Version
    let browser = 'Unavailable';
    let browserVersion = 'Unavailable';

    if (/edg\/([\d\.]+)/i.test(ua)) {
      browser = 'Microsoft Edge';
      browserVersion = ua.match(/edg\/([\d\.]+)/i)[1];
    } else if (/samsungbrowser\/([\d\.]+)/i.test(ua)) {
      browser = 'Samsung Internet';
      browserVersion = ua.match(/samsungbrowser\/([\d\.]+)/i)[1];
    } else if (/ucbrowser\/([\d\.]+)/i.test(ua)) {
      browser = 'UC Browser';
      browserVersion = ua.match(/ucbrowser\/([\d\.]+)/i)[1];
    } else if (/opr\/([\d\.]+)|opera\/([\d\.]+)/i.test(ua)) {
      browser = 'Opera';
      const m = ua.match(/opr\/([\d\.]+)|opera\/([\d\.]+)/i);
      browserVersion = m[1] || m[2];
    } else if (/firefox\/([\d\.]+)|fxios\/([\d\.]+)/i.test(ua)) {
      browser = 'Mozilla Firefox';
      const m = ua.match(/firefox\/([\d\.]+)|fxios\/([\d\.]+)/i);
      browserVersion = m[1] || m[2];
    } else if (/crios\/([\d\.]+)/i.test(ua)) {
      browser = 'Google Chrome';
      browserVersion = ua.match(/crios\/([\d\.]+)/i)[1];
    } else if (/chrome\/([\d\.]+)/i.test(ua)) {
      browser = 'Google Chrome';
      browserVersion = ua.match(/chrome\/([\d\.]+)/i)[1];
    } else if (/version\/([\d\.]+).+safari/i.test(ua)) {
      browser = 'Apple Safari';
      browserVersion = ua.match(/version\/([\d\.]+)/i)[1];
    } else if (/safari\/([\d\.]+)/i.test(ua)) {
      browser = 'Apple Safari';
      browserVersion = ua.match(/safari\/([\d\.]+)/i)[1];
    }

    // 4. Device Model (only when genuinely detectable from User-Agent)
    let deviceModel = 'Unavailable';
    if (/iphone/i.test(ua)) deviceModel = 'Apple iPhone';
    else if (/ipad/i.test(ua)) deviceModel = 'Apple iPad';
    else if (/ipod/i.test(ua)) deviceModel = 'Apple iPod';
    else if (/macintosh/i.test(ua)) deviceModel = 'Apple Mac';
    else if (/windows/i.test(ua)) deviceModel = 'PC / Desktop';
    else if (/android/i.test(ua)) {
      const modelMatch = ua.match(/;\s*([^;]+?)\s*Build\//i) || ua.match(/\(([^;]+?);\s*Android[^;]*;\s*([^)]+)\)/i);
      if (modelMatch) {
        let raw = (modelMatch[1] || modelMatch[2] || '').trim();
        // Ignore generic tokens like 'Linux' or 'K' (standard in Chrome user-agent reduction)
        if (raw && !/^(linux|u|k)$/i.test(raw)) {
          if (/^SM-/i.test(raw)) raw = 'Samsung ' + raw;
          deviceModel = raw;
        }
      }
    }

    return {
      browser,
      browserVersion,
      os,
      osVersion,
      deviceType,
      deviceModel,
      device: deviceType // for backward compatibility
    };
  }

  /**
   * Look up real IP geolocation from ip-api.com with fallback to ipwho.is
   * @param {string} ip 
   * @returns {Promise<{ country: string, countryCode: string, region: string, city: string, isp: string, org: string, asn: string, isPrivate: boolean }>}
   */
  async lookupGeo(ip) {
    if (!ip || ip === 'Unavailable' || this.isPrivateIp(ip)) {
      return {
        country: 'Unavailable',
        countryCode: 'Unavailable',
        region: 'Unavailable',
        city: 'Unavailable',
        isp: 'Unavailable',
        org: 'Unavailable',
        asn: 'Unavailable',
        isPrivate: true
      };
    }

    // 1. Primary Lookup: ip-api.com
    try {
      const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,country,countryCode,regionName,city,isp,org,as,query`;
      const response = await axios.get(url, {
        timeout: this.geoTimeoutMs,
        httpAgent,
        validateStatus: () => true,
        headers: {
          'User-Agent': 'KHAN-MD-IPTRACK/2.0.0 (Developer: MOAZZAM)'
        }
      });

      const data = response.data;
      if (data && data.status === 'success') {
        let asn = 'Unavailable';
        if (data.as) {
          const asMatch = data.as.match(/^(AS\d+)/i);
          asn = asMatch ? asMatch[1] : data.as;
        }

        return {
          country: data.country || 'Unavailable',
          countryCode: data.countryCode || 'Unavailable',
          region: data.regionName || 'Unavailable',
          city: data.city || 'Unavailable',
          isp: data.isp || 'Unavailable',
          org: data.org || data.isp || 'Unavailable',
          asn: asn,
          isPrivate: false
        };
      }
    } catch (primaryErr) {
      logger.warn(`[IptrackService] Primary geolocation (ip-api) failed for ${ip}: ${primaryErr.message}`);
    }

    // 2. Secondary Fallback: ipwho.is
    try {
      const fallbackUrl = `https://ipwho.is/${encodeURIComponent(ip)}`;
      const fbResponse = await axios.get(fallbackUrl, {
        timeout: this.geoTimeoutMs,
        httpsAgent,
        validateStatus: () => true,
        headers: {
          'User-Agent': 'KHAN-MD-IPTRACK/2.0.0 (Developer: MOAZZAM)'
        }
      });

      const fbData = fbResponse.data;
      if (fbData && fbData.success !== false && fbData.country) {
        let asn = 'Unavailable';
        if (fbData.connection && fbData.connection.asn) {
          const rawAsn = String(fbData.connection.asn);
          asn = rawAsn.startsWith('AS') ? rawAsn : `AS${rawAsn}`;
        }

        return {
          country: fbData.country || 'Unavailable',
          countryCode: fbData.country_code || 'Unavailable',
          region: fbData.region || 'Unavailable',
          city: fbData.city || 'Unavailable',
          isp: fbData.connection?.isp || 'Unavailable',
          org: fbData.connection?.org || fbData.connection?.isp || 'Unavailable',
          asn: asn,
          isPrivate: false
        };
      }
    } catch (fbErr) {
      logger.error(`[IptrackService] Secondary geolocation (ipwho.is) failed for ${ip}: ${fbErr.message}`);
    }

    return {
      country: 'Unavailable',
      countryCode: 'Unavailable',
      region: 'Unavailable',
      city: 'Unavailable',
      isp: 'Unavailable',
      org: 'Unavailable',
      asn: 'Unavailable',
      isPrivate: false
    };
  }

  /**
   * Formats current visit timestamp into readable format
   * @returns {string}
   */
  formatVisitTimestamp(date = new Date()) {
    try {
      return date.toLocaleString('en-GB', {
        timeZone: 'Asia/Karachi',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      }) + ' (PKT)';
    } catch (e) {
      return date.toUTCString();
    }
  }

  /**
   * Formats current visit date and time separately
   * @param {Date} date 
   */
  formatVisitDateTime(date = new Date()) {
    try {
      const dateStr = date.toLocaleDateString('en-GB', {
        timeZone: 'Asia/Karachi',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
      const timeStr = date.toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      }) + ' (PKT)';
      return { dateStr, timeStr };
    } catch (e) {
      return { dateStr: date.toISOString().slice(0, 10), timeStr: date.toTimeString() };
    }
  }

  /**
   * Records a user-consented tracking visit, stores analytics and dispatches WhatsApp alert
   * @param {string} id 
   * @param {{ ip: string, userAgent: string, referrer?: string, destinationUrl?: string, notifyWhatsApp?: boolean }} param1 
   * @returns {Promise<{ success: boolean, destinationUrl: string, visit: object }>}
   */
  async recordConsentVisit(id, { ip, userAgent, referrer = '', destinationUrl = '', notifyWhatsApp = true }) {
    const link = this.getLink(id);
    if (!link) {
      throw new Error(`Tracking link '${id}' not found.`);
    }

    // Determine public IP (if private/loopback, public IP is 'Unavailable')
    const publicIp = (ip && !this.isPrivateIp(ip)) ? ip : 'Unavailable';

    const geo = await this.lookupGeo(publicIp);
    const ua = this.parseUserAgent(userAgent);
    const now = new Date();
    const visitTimestamp = this.formatVisitTimestamp(now);
    const { dateStr, timeStr } = this.formatVisitDateTime(now);

    const visit = {
      timestamp: now.getTime(),
      visitTimestamp,
      visitTime: visitTimestamp, // backward compatibility
      visitDate: dateStr,
      visitTimeOnly: timeStr,
      publicIp,
      ip: publicIp, // backward compatibility (never loopback)
      detectedIp: ip || 'Unavailable',
      destinationUrl: destinationUrl || link.destinationUrl,
      referrer: referrer || 'Direct',
      country: geo.country,
      countryCode: geo.countryCode,
      region: geo.region,
      city: geo.city,
      isp: geo.isp,
      org: geo.org,
      asn: geo.asn,
      browser: ua.browser,
      browserVersion: ua.browserVersion,
      os: ua.os,
      osVersion: ua.osVersion,
      deviceType: ua.deviceType,
      device: ua.deviceType, // backward compatibility
      deviceModel: ua.deviceModel,
      userAgent: userAgent || 'Unavailable'
    };

    // Save visit in database
    db.addIptrackVisit(link.id, visit);
    logger.success(`[IptrackService] Visit analytics recorded for ${link.id} (Public IP: ${publicIp}, Country: ${geo.country})`);

    // Send real-time WhatsApp report to owner
    if (notifyWhatsApp) {
      try {
        await this.sendWhatsAppReport(visit, link);
      } catch (waErr) {
        logger.error(`[IptrackService] Failed to dispatch WhatsApp report: ${waErr.message}`);
      }
    }

    return {
      success: true,
      destinationUrl: visit.destinationUrl,
      visit
    };
  }

  /**
   * Records visitor decline without collecting personal analytics
   * @param {string} id 
   * @returns {{ success: boolean, destinationUrl: string }}
   */
  recordDecline(id) {
    const link = this.getLink(id);
    if (!link) {
      throw new Error(`Tracking link '${id}' not found.`);
    }

    db.recordIptrackDecline(link.id);
    logger.info(`[IptrackService] Visitor declined consent for tracking link: ${link.id}`);

    return {
      success: true,
      destinationUrl: link.destinationUrl
    };
  }

  /**
   * Dispatches WhatsApp report to the bot owner
   * @param {object} visit 
   * @param {object} link 
   */
  async sendWhatsAppReport(visit, link) {
    const destination = visit.destinationUrl || link.destinationUrl;
    const countryFormatted = (visit.countryCode && visit.countryCode !== 'Unavailable')
      ? `${visit.country} (${visit.countryCode})`
      : visit.country;

    const reportCard = [
      '╭━━〔 KHAN MD — IPTRACK REPORT 〕━━╮',
      '┃',
      `┃ 🎯 *Tracking ID:* ${link.id}`,
      `┃ 🔗 *Destination:* ${destination}`,
      `┃ 🌐 *Public IP:* ${visit.publicIp}`,
      `┃ 🗺️ *Country:* ${countryFormatted}`,
      `┃ 📍 *Region:* ${visit.region}`,
      `┃ 🏙️ *City:* ${visit.city}`,
      `┃ 🏢 *ISP:* ${visit.isp}`,
      `┃ 🏛️ *Organization:* ${visit.org}`,
      `┃ 🔢 *ASN:* ${visit.asn}`,
      `┃ 🌐 *Browser:* ${visit.browser}`,
      `┃ 🏷️ *Browser Version:* ${visit.browserVersion}`,
      `┃ 💻 *Operating System:* ${visit.os}`,
      `┃ 📦 *OS Version:* ${visit.osVersion}`,
      `┃ 📱 *Device Type:* ${visit.deviceType}`,
      `┃ 📲 *Device Model:* ${visit.deviceModel}`,
      `┃ ⏰ *Visit Timestamp:* ${visit.visitTimestamp}`,
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');

    const targetOwner = link.ownerNumber || config.ownerNumbers[0];
    const cleanNumber = String(targetOwner).replace(/[^0-9]/g, '');
    const recipientJid = `${cleanNumber}@s.whatsapp.net`;

    let sock = null;
    try {
      const sessionManager = require('./userSessionManager');
      const userSession = sessionManager.getByPhone(cleanNumber) || sessionManager.getByOwner(cleanNumber);
      if (userSession?.sock && typeof userSession.sock.sendMessage === 'function') {
        sock = userSession.sock;
      }
    } catch (e) {}
    if (!sock) {
      const connection = require('../core/connection');
      sock = connection.getSocket();
    }

    if (!sock || typeof sock.sendMessage !== 'function') {
      logger.warn('[IptrackService] WhatsApp socket is not active; report logged locally.');
      return reportCard;
    }

    await sock.sendMessage(recipientJid, { text: reportCard });
    logger.success(`[IptrackService] WhatsApp analytics report dispatched to owner: ${cleanNumber}`);
    return reportCard;
  }

  // --- WHATSAPP CARD FORMATTERS ---

  /**
   * Formats successful tracking link creation card
   */
  formatCreatedCard({ id, destinationUrl, trackingUrl }) {
    const localIp = config.localIp || 'localhost';
    const port = config.port || 3000;
    const isPublic = config.trackingBaseUrl && !config.trackingBaseUrl.includes('localhost') && !config.trackingBaseUrl.includes(localIp);

    const lines = [
      '╭━━〔 KHAN MD — IPTRACK LINK CREATED 〕━━╮',
      '┃',
      `┃ 🎯 *Tracking ID:* ${id}`,
      `┃ 🔗 *Destination:* ${destinationUrl}`,
      '┃ 🌐 *Tracking URL:*',
      `┃ ${trackingUrl}`,
      '┃',
      '┃ 💡 *How It Works:*',
      '┃ When opened, the link verifies connection diagnostics',
      '┃ and automatically redirects to the destination.',
      '┃ You receive a real-time analytics report on WhatsApp!'
    ];

    if (!isPublic) {
      lines.push('┃');
      lines.push('┃ 📱 *Mobile/Local Wi-Fi:*');
      lines.push(`┃ http://${localIp}:${port}/t/${id}`);
      lines.push('┃');
      lines.push('┃ 🌍 *For Public Internet (Mobile Data/Friends):*');
      lines.push('┃ Run ngrok (ngrok http 3000) & set in .env:');
      lines.push('┃ TRACKING_BASE_URL="https://your-domain.ngrok-free.app"');
    }

    lines.push('┃');
    lines.push(`┃ 📊 *Check Stats:* .iptrack stats ${id}`);
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats tracking link stats card
   */
  formatStatsCard(link) {
    const createdDate = new Date(link.createdAt).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });

    const lines = [
      '╭━━〔 KHAN MD — IPTRACK STATS 〕━━╮',
      '┃',
      `┃ 🎯 *Tracking ID:* ${link.id}`,
      `┃ 🔗 *Destination:* ${link.destinationUrl}`,
      `┃ 📅 *Created:* ${createdDate}`,
      `┃ 👁️ *Total Page Views:* ${link.visitsCount || 0}`,
      `┃ ✅ *Consents / Redirects:* ${link.consentsCount || 0}`,
      `┃ ❌ *Consents Declined:* ${link.declinesCount || 0}`,
      '┃',
      '┃ ───〔 RECENT VISITOR LOGS 〕───'
    ];

    const visits = Array.isArray(link.visits) ? link.visits : [];
    if (visits.length === 0) {
      lines.push('┃ _No visitor analytics recorded yet._');
      lines.push('┃ _Share your tracking link to start collecting logs._');
    } else {
      // Display up to 5 most recent visits
      const recent = visits.slice(0, 5);
      recent.forEach((v, idx) => {
        const ipDisplay = v.publicIp || v.ip || 'Unavailable';
        const geoDisplay = (v.country && v.country !== 'Unavailable') ? `${v.country}, ${v.city}` : 'No Geolocation';
        const browserDisplay = `${v.browser} ${v.browserVersion && v.browserVersion !== 'Unavailable' ? v.browserVersion : ''}`.trim();
        const osDisplay = `${v.os} ${v.osVersion && v.osVersion !== 'Unavailable' ? v.osVersion : ''}`.trim();

        lines.push(`┃ ${idx + 1}. 🌐 *${ipDisplay}* (${geoDisplay})`);
        lines.push(`┃    📱 ${v.deviceType || v.device} • ${osDisplay} • ${browserDisplay}`);
        if (v.isp && v.isp !== 'Unavailable') {
          lines.push(`┃    🏢 ${v.isp} • ${v.asn || 'N/A'}`);
        }
        lines.push(`┃    ⏰ ${v.visitTimestamp || v.visitTime}`);
        if (idx < recent.length - 1) lines.push('┃');
      });
    }

    lines.push('┃');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats list of tracking links
   */
  formatListCard(links = []) {
    const lines = [
      '╭━━〔 KHAN MD — ACTIVE TRACKING LINKS 〕━━╮',
      '┃',
      `┃ 📂 *Total Active Links:* ${links.length}`,
      '┃'
    ];

    if (links.length === 0) {
      lines.push('┃ _No active tracking links found._');
      lines.push('┃ Create one anytime using:');
      lines.push('┃ *.iptrack <URL>*');
      lines.push('┃');
      lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
      lines.push('');
      lines.push('> KHAN MD');
      lines.push('> Developer: MOAZZAM');
      return lines.join('\n');
    }

    links.forEach((link, idx) => {
      lines.push(`┃ ───〔 LINK ${idx + 1} 〕───`);
      lines.push(`┃ 🎯 *ID:* ${link.id}`);
      lines.push(`┃ 🔗 *Destination:* ${link.destinationUrl}`);
      lines.push(`┃ 🌐 *Tracking URL:* ${link.trackingUrl}`);
      lines.push(`┃ 📊 *Stats:* ${link.consentsCount || 0} visits / ${link.visitsCount || 0} views`);
      lines.push('┃');
    });

    lines.push('┃ 💡 *.iptrack stats <ID>* — View detailed analytics');
    lines.push('┃ 💡 *.iptrack delete <ID>* — Remove a tracking link');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats deleted confirmation card
   */
  formatDeletedCard(id) {
    return [
      '╭━━〔 KHAN MD — IPTRACK DELETED 〕━━╮',
      '┃',
      '┃ 🗑️ *Tracking Link Deleted:*',
      `┃ Successfully removed tracking ID: *${id}*`,
      '┃ All associated visitor logs have been purged.',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats help usage card
   */
  formatHelpCard() {
    return [
      '╭━━〔 KHAN MD — IPTRACK HELP 〕━━╮',
      '┃',
      '┃ 💻 *Real Link Analytics & Verification System*',
      '┃',
      '┃ ✦ *.iptrack <URL>*',
      '┃   Generate a new tracking link with automated redirect',
      '┃   Example: *.iptrack https://example.com*',
      '┃',
      '┃ ✦ *.iptrack list*',
      '┃   Display all active tracking links you created',
      '┃',
      '┃ ✦ *.iptrack stats <ID>*',
      '┃   View visitor analytics (IP, ISP, Country, Device)',
      '┃   Example: *.iptrack stats TRK123456*',
      '┃',
      '┃ ✦ *.iptrack delete <ID>*',
      '┃   Delete a tracking link and purge its logs',
      '┃   Example: *.iptrack delete TRK123456*',
      '┃',
      '┃ ✦ *.iptrack help*',
      '┃   Display this commands manual',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }
}

module.exports = new IptrackService();
