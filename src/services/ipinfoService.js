/**
 * KHAN MD — IP Intelligence & OSINT Service
 * Developer: MOAZZAM
 * 
 * Provides production-grade public IP intelligence & OSINT lookups:
 * - Strict IPv4 & IPv6 validation
 * - Rejection of private (RFC 1918), loopback, CGNAT, link-local, multicast & reserved bogon ranges
 * - Resilient DNS resolver with authoritative upstream servers (8.8.8.8 / 1.1.1.1)
 * - Multi-provider fallback architecture: ip-api.com -> ipwho.is -> ipinfo.io
 * - Official Tor Project DNSEL real-time exit node detection (dnsel.torproject.org)
 * - Proxy, hosting / datacenter, and mobile connection detection
 * - In-memory LRU TTL caching (15-minute expiration) to avoid rate limits
 * - Cyber OSINT WhatsApp card layout with approximate geolocation disclaimer
 * - Strict adherence to "Never invent missing information" — displays 'Not Available'
 */

const dns = require('dns');
const net = require('net');
const axios = require('axios');
const config = require('../config/config');
const logger = require('../helpers/logger');

// Resilient authoritative public DNS servers (used only for Tor DNSEL queries)
const PUBLIC_DNS_SERVERS = ['8.8.8.8', '1.1.1.1', '8.8.4.4', '1.0.0.1'];
const dnsResolver = new dns.Resolver();
dnsResolver.setServers(PUBLIC_DNS_SERVERS);

/**
 * Axios instance with default OS DNS (no custom lookup agent).
 * OS getaddrinfo resolves all target APIs (ip-api.com, ipwho.is, ipinfo.io)
 * in under 30ms on this host. Custom resolvers caused 4s+ delays due to
 * event-loop contention during module loading and background KV sync.
 */

class IpinfoService {
  constructor() {
    this.timeoutMs = 10000;
    // In-memory cache: ip -> { data, timestamp }
    this.cache = new Map();
    this.cacheTtlMs = 15 * 60 * 1000; // 15 minutes
    this.maxCacheSize = 500;
  }

  /**
   * Sanitizes and parses raw IP input string
   * Strips protocols, query strings, port numbers, brackets
   * @param {string} rawInput 
   * @returns {string}
   */
  sanitizeIpInput(rawInput) {
    if (!rawInput || typeof rawInput !== 'string') return '';
    let clean = rawInput.trim();

    // Strip URL schemes (http://, https://)
    clean = clean.replace(/^https?:\/\//i, '');

    // Strip paths and query strings
    clean = clean.split('/')[0].split('?')[0].split('#')[0];

    // Strip brackets around IPv6 [2001:db8::1]
    if (clean.startsWith('[') && clean.includes(']')) {
      clean = clean.substring(1, clean.indexOf(']'));
    }

    // Strip IPv4 port (e.g. 8.8.8.8:53)
    if (clean.includes('.') && clean.includes(':')) {
      const parts = clean.split(':');
      if (parts.length === 2 && !isNaN(parts[1])) {
        clean = parts[0];
      }
    }

    // Remove IPv4-mapped IPv6 prefix
    if (clean.startsWith('::ffff:')) {
      clean = clean.replace(/^::ffff:/i, '');
    }

    return clean.trim();
  }

  /**
   * Validates IP address format and checks for private / loopback / reserved ranges
   * @param {string} rawInput 
   * @returns {{ valid: boolean, ip?: string, version?: string, isPrivate?: boolean, error?: string }}
   */
  validateIp(rawInput) {
    const ip = this.sanitizeIpInput(rawInput);
    if (!ip) {
      return {
        valid: false,
        error: 'No IP address provided.\nUsage: *.ipinfo <IP Address>*\nExample: *.ipinfo 8.8.8.8*'
      };
    }

    const family = net.isIP(ip);
    if (family === 0) {
      return {
        valid: false,
        error: `Invalid IP address format: "${ip}".\nPlease provide a valid public IPv4 or IPv6 address.\nExample: *.ipinfo 8.8.8.8*`
      };
    }

    const version = family === 4 ? 'IPv4' : 'IPv6';

    // IPv4 Range Checks
    if (family === 4) {
      const parts = ip.split('.').map(Number);
      if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
        return { valid: false, error: 'Malformed IPv4 address format.' };
      }

      const [a, b, c] = parts;

      // Loopback (127.0.0.0/8)
      if (a === 127) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is a loopback address (RFC 1122).` };
      }

      // Private Networks (RFC 1918)
      if (a === 10) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" belongs to a private network (10.0.0.0/8 - RFC 1918).` };
      }
      if (a === 172 && b >= 16 && b <= 31) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" belongs to a private network (172.16.0.0/12 - RFC 1918).` };
      }
      if (a === 192 && b === 168) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" belongs to a private network (192.168.0.0/16 - RFC 1918).` };
      }

      // Link-Local (169.254.0.0/16 - RFC 3927)
      if (a === 169 && b === 254) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is a link-local address (169.254.0.0/16 - RFC 3927).` };
      }

      // Shared Address Space / CGNAT (100.64.0.0/10 - RFC 6598)
      if (a === 100 && b >= 64 && b <= 127) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is a Carrier-Grade NAT (CGNAT) address (100.64.0.0/10 - RFC 6598).` };
      }

      // Current Network (0.0.0.0/8)
      if (a === 0) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is a current network source address (0.0.0.0/8 - RFC 1122).` };
      }

      // Multicast (224.0.0.0/4 - RFC 5771)
      if (a >= 224 && a <= 239) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is a multicast address (224.0.0.0/4 - RFC 5771).` };
      }

      // Reserved / Future Use (240.0.0.0/4 - RFC 1112)
      if (a >= 240 && a <= 255) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is reserved for future use or broadcast (240.0.0.0/4 - RFC 1112).` };
      }

      // Documentation Ranges (TEST-NET)
      if (
        (a === 192 && b === 0 && c === 2) ||
        (a === 198 && b === 51 && c === 100) ||
        (a === 203 && b === 0 && c === 113)
      ) {
        return { valid: false, isPrivate: true, error: `IP "${ip}" is reserved for documentation and examples (RFC 5737).` };
      }
    }

    // IPv6 Range Checks
    if (family === 6) {
      const lower = ip.toLowerCase();

      // Loopback (::1) & Unspecified (::)
      if (lower === '::1' || lower === '::') {
        return { valid: false, isPrivate: true, error: `IPv6 "${ip}" is a loopback/unspecified address (RFC 4291).` };
      }

      // Unique Local (fc00::/7 - RFC 4193)
      if (lower.startsWith('fc') || lower.startsWith('fd')) {
        return { valid: false, isPrivate: true, error: `IPv6 "${ip}" is a Unique Local Address (ULA - RFC 4193).` };
      }

      // Link-Local (fe80::/10 - RFC 4291)
      if (/^fe[89ab]/i.test(lower)) {
        return { valid: false, isPrivate: true, error: `IPv6 "${ip}" is a link-local address (fe80::/10 - RFC 4291).` };
      }

      // Multicast (ff00::/8 - RFC 4291)
      if (lower.startsWith('ff')) {
        return { valid: false, isPrivate: true, error: `IPv6 "${ip}" is a multicast address (ff00::/8 - RFC 4291).` };
      }

      // Documentation (2001:db8::/32 - RFC 3849)
      if (lower.startsWith('2001:db8:') || lower === '2001:db8::') {
        return { valid: false, isPrivate: true, error: `IPv6 "${ip}" is reserved for documentation (RFC 3849).` };
      }
    }

    return {
      valid: true,
      ip,
      version
    };
  }

  /**
   * Queries Tor Project's official DNS Exit List (DNSEL)
   * Authoritative, real-time Tor exit node verification
   * @param {string} ip 
   * @returns {Promise<boolean>}
   */
  async checkTorExitNode(ip) {
    if (!ip || ip.includes(':')) return false; // DNSEL primarily indexes IPv4 exit nodes
    try {
      const reversed = ip.split('.').reverse().join('.');
      const lookupHost = `${reversed}.dnsel.torproject.org`;
      return new Promise((resolve) => {
        dnsResolver.resolve4(lookupHost, (err, addresses) => {
          if (!err && addresses && addresses.includes('127.0.0.2')) {
            resolve(true);
          } else {
            resolve(false);
          }
        });
      });
    } catch (e) {
      return false;
    }
  }

  /**
   * Primary Provider: ip-api.com
   * Documented fields: 66846719 (all fields including proxy, hosting, mobile, reverse)
   */
  async fetchFromIpApi(ip) {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,continent,continentCode,country,countryCode,region,regionName,city,district,zip,lat,lon,timezone,offset,currency,isp,org,as,asname,reverse,mobile,proxy,hosting,query`;
    const res = await axios.get(url, {
      timeout: this.timeoutMs,
      validateStatus: () => true,
      headers: {
        'User-Agent': 'KHAN-MD-OSINT-Service/1.0 (Developer: MOAZZAM)'
      }
    });

    const data = res.data;
    if (!data || data.status !== 'success') {
      const errMsg = data?.message || `HTTP ${res.status}`;
      throw new Error(`ip-api error: ${errMsg}`);
    }

    // Clean ASN format
    let asn = 'Not Available';
    if (data.as) {
      const match = data.as.match(/^(AS\d+)/i);
      asn = match ? match[1] : data.as;
    }

    let coords = 'Not Available';
    if (typeof data.lat === 'number' && typeof data.lon === 'number') {
      coords = `${data.lat.toFixed(4)}, ${data.lon.toFixed(4)}`;
    }

    let tz = 'Not Available';
    if (data.timezone) {
      let offsetStr = '';
      if (typeof data.offset === 'number') {
        const hours = Math.floor(Math.abs(data.offset) / 3600);
        const sign = data.offset >= 0 ? '+' : '-';
        offsetStr = ` (UTC${sign}${String(hours).padStart(2, '0')}:00)`;
      }
      tz = `${data.timezone}${offsetStr}`;
    }

    return {
      source: 'ip-api.com',
      ip: data.query || ip,
      country: data.country || 'Not Available',
      countryCode: data.countryCode || 'Not Available',
      continent: data.continent || 'Not Available',
      region: data.regionName || data.region || 'Not Available',
      city: data.city || 'Not Available',
      postal: data.zip || 'Not Available',
      timezone: tz,
      coordinates: coords,
      isp: data.isp || 'Not Available',
      org: data.org || data.isp || 'Not Available',
      asn: asn,
      hostname: data.reverse || 'Not Available',
      mobile: typeof data.mobile === 'boolean' ? (data.mobile ? 'Yes' : 'No') : 'Not Available',
      proxy: typeof data.proxy === 'boolean' ? (data.proxy ? 'Yes' : 'No') : 'Not Available',
      hosting: typeof data.hosting === 'boolean' ? (data.hosting ? 'Yes' : 'No') : 'Not Available',
      vpn: typeof data.proxy === 'boolean' ? (data.proxy ? 'Likely (Proxy/VPN)' : 'No') : 'Not Available'
    };
  }

  /**
   * Secondary Provider: ipwho.is
   */
  async fetchFromIpWhoIs(ip) {
    const url = `https://ipwho.is/${encodeURIComponent(ip)}`;
    const res = await axios.get(url, {
      timeout: this.timeoutMs,
      validateStatus: () => true,
      headers: {
        'User-Agent': 'KHAN-MD-OSINT-Service/1.0 (Developer: MOAZZAM)'
      }
    });

    const data = res.data;
    if (!data || data.success === false) {
      const errMsg = data?.message || `HTTP ${res.status}`;
      throw new Error(`ipwho.is error: ${errMsg}`);
    }

    let asn = 'Not Available';
    if (data.connection?.asn) {
      const raw = String(data.connection.asn);
      asn = raw.startsWith('AS') ? raw : `AS${raw}`;
    }

    let coords = 'Not Available';
    if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
      coords = `${data.latitude.toFixed(4)}, ${data.longitude.toFixed(4)}`;
    }

    let tz = 'Not Available';
    if (data.timezone?.id) {
      const utc = data.timezone.utc ? ` (UTC${data.timezone.utc})` : '';
      tz = `${data.timezone.id}${utc}`;
    }

    return {
      source: 'ipwho.is',
      ip: data.ip || ip,
      country: data.country || 'Not Available',
      countryCode: data.country_code || 'Not Available',
      continent: data.continent || 'Not Available',
      region: data.region || 'Not Available',
      city: data.city || 'Not Available',
      postal: data.postal || 'Not Available',
      timezone: tz,
      coordinates: coords,
      isp: data.connection?.isp || 'Not Available',
      org: data.connection?.org || data.connection?.isp || 'Not Available',
      asn: asn,
      hostname: data.connection?.domain || 'Not Available',
      mobile: 'Not Available',
      proxy: 'Not Available',
      hosting: 'Not Available',
      vpn: 'Not Available'
    };
  }

  /**
   * Tertiary Provider: ipinfo.io (Supports optional IPINFO_TOKEN)
   */
  async fetchFromIpInfoIo(ip) {
    const token = config.ipinfoToken || process.env.IPINFO_TOKEN || '';
    const tokenParam = token ? `?token=${encodeURIComponent(token)}` : '';
    const url = `https://ipinfo.io/${encodeURIComponent(ip)}/json${tokenParam}`;

    const res = await axios.get(url, {
      timeout: this.timeoutMs,
      validateStatus: () => true,
      headers: {
        'User-Agent': 'KHAN-MD-OSINT-Service/1.0 (Developer: MOAZZAM)'
      }
    });

    const data = res.data;
    if (!data || data.error || res.status >= 400) {
      const errMsg = data?.error?.message || `HTTP ${res.status}`;
      throw new Error(`ipinfo.io error: ${errMsg}`);
    }

    let asn = 'Not Available';
    let org = data.org || 'Not Available';
    if (data.org) {
      const parts = data.org.split(' ');
      if (parts[0] && parts[0].startsWith('AS')) {
        asn = parts[0];
        org = parts.slice(1).join(' ') || parts[0];
      }
    }

    // Privacy detection available with token
    let vpn = 'Not Available';
    let proxy = 'Not Available';
    let hosting = 'Not Available';
    let tor = 'Not Available';

    if (data.privacy) {
      if (typeof data.privacy.vpn === 'boolean') vpn = data.privacy.vpn ? 'Yes' : 'No';
      if (typeof data.privacy.proxy === 'boolean') proxy = data.privacy.proxy ? 'Yes' : 'No';
      if (typeof data.privacy.hosting === 'boolean') hosting = data.privacy.hosting ? 'Yes' : 'No';
      if (typeof data.privacy.tor === 'boolean') tor = data.privacy.tor ? 'Yes' : 'No';
    }

    return {
      source: 'ipinfo.io',
      ip: data.ip || ip,
      country: data.country || 'Not Available',
      countryCode: data.country || 'Not Available',
      continent: 'Not Available',
      region: data.region || 'Not Available',
      city: data.city || 'Not Available',
      postal: data.postal || 'Not Available',
      timezone: data.timezone || 'Not Available',
      coordinates: data.loc || 'Not Available',
      isp: org,
      org: org,
      asn: asn,
      hostname: data.hostname || 'Not Available',
      mobile: 'Not Available',
      proxy: proxy,
      hosting: hosting,
      vpn: vpn,
      torPrivacy: tor
    };
  }

  /**
   * Main IP Intelligence Lookup Method with Multi-Source Fallback & Cache
   * @param {string} rawInput 
   * @returns {Promise<{ success: boolean, data?: object, cached?: boolean, error?: string }>}
   */
  async lookupIp(rawInput) {
    const check = this.validateIp(rawInput);
    if (!check.valid) {
      return { success: false, error: check.error };
    }

    const ip = check.ip;
    const version = check.version;

    // 1. Check in-memory cache
    const cachedEntry = this.cache.get(ip);
    if (cachedEntry && (Date.now() - cachedEntry.timestamp < this.cacheTtlMs)) {
      return {
        success: true,
        data: cachedEntry.data,
        cached: true
      };
    }

    // 2. Concurrently check Tor Project DNSEL
    const torCheckPromise = this.checkTorExitNode(ip).catch(() => false);

    let result = null;
    let lastError = null;

    // 3. Provider Waterfall: ip-api.com -> ipwho.is -> ipinfo.io
    try {
      result = await this.fetchFromIpApi(ip);
    } catch (e1) {
      lastError = e1.message;
      logger.warn(`[IpinfoService] Primary provider (ip-api) failed for ${ip}: ${e1.message}. Falling back to ipwho.is...`);
      try {
        result = await this.fetchFromIpWhoIs(ip);
      } catch (e2) {
        lastError = e2.message;
        logger.warn(`[IpinfoService] Secondary provider (ipwho.is) failed for ${ip}: ${e2.message}. Falling back to ipinfo.io...`);
        try {
          result = await this.fetchFromIpInfoIo(ip);
        } catch (e3) {
          lastError = e3.message;
          logger.error(`[IpinfoService] All IP intelligence providers failed for ${ip}: ${e3.message}`);
        }
      }
    }

    if (!result) {
      return {
        success: false,
        error: `Unable to retrieve IP intelligence for "${ip}".\nDetails: ${lastError || 'All upstream providers timed out or rate limited.'}`
      };
    }

    // 4. Attach Tor Result
    const isTor = await torCheckPromise;
    result.tor = isTor ? 'Yes 🧅' : (result.torPrivacy && result.torPrivacy !== 'Not Available' ? result.torPrivacy : 'No');
    result.version = version;

    // 5. Store in Cache (maintain max size)
    if (this.cache.size >= this.maxCacheSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(ip, { data: result, timestamp: Date.now() });

    return {
      success: true,
      data: result,
      cached: false
    };
  }

  /**
   * Formats the intelligence data into the requested Cyber OSINT WhatsApp card layout
   * @param {object} item 
   * @returns {string}
   */
  formatIpIntelligenceCard(item) {
    const lines = [
      '╭━━〔 🔎 KHAN MD — IP INTELLIGENCE 〕━━╮',
      '┃',
      `┃ 🌐 *IP Address:* ${item.ip}`,
      `┃ 📡 *IP Version:* ${item.version || 'IPv4'}`,
      `┃ 🌍 *Country:* ${item.country}${item.countryCode && item.countryCode !== 'Not Available' ? ` (${item.countryCode})` : ''}`,
      `┃ 🗺️ *Continent:* ${item.continent || 'Not Available'}`,
      `┃ 🏛️ *Region:* ${item.region || 'Not Available'}`,
      `┃ 🏙️ *City:* ${item.city || 'Not Available'}`,
      `┃ 📮 *Postal Code:* ${item.postal || 'Not Available'}`,
      `┃ 🕒 *Timezone:* ${item.timezone || 'Not Available'}`,
      `┃ 📍 *Approx. Coordinates:* ${item.coordinates || 'Not Available'}`,
      '┃',
      '┃ ───〔 NETWORK DETAILS 〕───',
      `┃ 🏢 *ISP:* ${item.isp || 'Not Available'}`,
      `┃ 🏛️ *Organization:* ${item.org || 'Not Available'}`,
      `┃ 🔢 *ASN:* ${item.asn || 'Not Available'}`,
      `┃ 🏷️ *Hostname:* ${item.hostname || 'Not Available'}`,
      '┃',
      '┃ ───〔 SECURITY & ROUTING 〕───',
      `┃ 🛡️ *VPN:* ${item.vpn || 'Not Available'}`,
      `┃ 🔐 *Proxy:* ${item.proxy || 'Not Available'}`,
      `┃ 🧅 *Tor Exit Node:* ${item.tor || 'No'}`,
      `┃ 🖥️ *Hosting / Datacenter:* ${item.hosting || 'Not Available'}`,
      `┃ 📱 *Mobile Cellular:* ${item.mobile || 'Not Available'}`,
      '┃',
      '┃ ⚠️ *Notice:* Geolocation is approximate and does',
      '┃ not establish exact physical location or identity.',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ];

    return lines.join('\n');
  }

  /**
   * Formats the command usage guide card
   * @returns {string}
   */
  formatUsageCard() {
    return [
      '╭━━〔 🔎 KHAN MD — IPINFO USAGE 〕━━╮',
      '┃',
      '┃ 💻 *Cyber OSINT IP Intelligence*',
      '┃ *Developer:* MOAZZAM',
      '┃',
      '┃ 📌 *Syntax:*',
      `┃ *${config.prefix}ipinfo <IP Address>*`,
      '┃',
      '┃ 💡 *Examples:*',
      `┃ *${config.prefix}ipinfo 8.8.8.8*`,
      `┃ *${config.prefix}ipinfo 1.1.1.1*`,
      `┃ *${config.prefix}ipinfo 2606:4700:4700::1111*`,
      '┃',
      '┃ 🛡️ *Features:*',
      '┃ • IPv4 & IPv6 Geolocation',
      '┃ • ISP, Organization & ASN Details',
      '┃ • VPN / Proxy / Tor / Hosting Detection',
      '┃ • Safe & Consent-Preserving OSINT Lookup',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }
}

module.exports = new IpinfoService();
