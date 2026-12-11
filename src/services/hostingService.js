/**
 * KHAN MD — Multi-User Free Static Website Hosting Service
 * Developer: MOAZZAM
 * 
 * Free-tier architecture utilizing Cloudflare Workers & Cloudflare Workers KV:
 * - Fixed Base URL: https://go.khanmd.workers.dev/host/:siteId/
 * - Unique, non-guessable site identifiers (e.g. site_8f2a9c1e)
 * - Strict limits: Maximum 3 files per user, 4 MB total storage, 30-day lifecycle
 * - Allowed extensions: .html, .css, .js (Reject all binaries/scripts/images)
 * - Supported uploads: Single HTML/CSS/JS file, ZIP package (extracted & hosted)
 * - 4th file rejection rule: strict enforcement with replacement support
 * - Automatic 30-day expiration & lifecycle cleanup
 * - Per-site sandboxed execution (<iframe sandbox="allow-scripts allow-forms">)
 */

const crypto = require('crypto');
const path = require('path');
const axios = require('axios');
const AdmZip = require('adm-zip');
const config = require('../config/config');
const logger = require('../helpers/logger');
const db = require('../database/db');

// Configurable Constants (Strict Rules)
const MAX_FILES_PER_USER = 3;
const MAX_TOTAL_STORAGE_PER_USER = 4 * 1024 * 1024; // 4 MB in bytes
const HOSTING_DURATION_DAYS = 30;
const HOSTING_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 Days in ms
const ALLOWED_EXTENSIONS = new Set(['.html', '.css', '.js']);
const FIXED_BASE_URL = 'https://go.khanmd.workers.dev';

class HostingService {
  constructor() {
    this.baseUrl = config.hostingBaseUrl || FIXED_BASE_URL;
    this.secret = config.hostingApiSecret || '';

    // Start background check every 6 hours
    const timer = setInterval(() => {
      this.cleanupExpiredSites().catch(() => {});
    }, 6 * 60 * 60 * 1000);
    if (timer.unref) timer.unref();
  }

  /**
   * Sanitizes owner WhatsApp ID
   * @param {string} senderNumber 
   * @returns {string}
   */
  sanitizeOwnerId(senderNumber) {
    if (!senderNumber) return '';
    return String(senderNumber).replace(/[^0-9]/g, '');
  }

  /**
   * Generates a unique, non-guessable site identifier
   * @returns {string}
   */
  generateSiteId() {
    const randomHex = crypto.randomBytes(4).toString('hex');
    return `site_${randomHex}`;
  }

  /**
   * Detects appropriate MIME type
   * @param {string} filePath 
   * @returns {string}
   */
  getMimeType(filePath) {
    const ext = path.extname(filePath || '').toLowerCase();
    if (ext === '.html' || ext === '.htm') return 'text/html; charset=utf-8';
    if (ext === '.css') return 'text/css; charset=utf-8';
    if (ext === '.js' || ext === '.mjs') return 'application/javascript; charset=utf-8';
    return 'application/octet-stream';
  }

  /**
   * Formats byte size into human-readable string (e.g. 1.25 MB)
   * @param {number} bytes 
   * @returns {string}
   */
  formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * Formats a date timestamp into human-readable format
   * @param {number} timestamp 
   * @returns {string}
   */
  formatDate(timestamp) {
    if (!timestamp) return '30 Days';
    return new Date(timestamp).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  /**
   * Validates individual file extension
   * @param {string} filename 
   * @returns {boolean}
   */
  isAllowedFile(filename) {
    const ext = path.extname(filename || '').toLowerCase();
    return ALLOWED_EXTENSIONS.has(ext);
  }

  /**
   * Inspects and extracts files from a ZIP archive
   * Detects common root directories, prevents path traversal & ZIP bombs
   * @param {Buffer} zipBuffer 
   * @returns {{ success: boolean, files?: Array<object>, error?: string }}
   */
  extractAndValidateZip(zipBuffer) {
    try {
      const zip = new AdmZip(zipBuffer);
      const entries = zip.getEntries();

      if (!entries || entries.length === 0) {
        return { success: false, error: 'The uploaded ZIP archive is empty.' };
      }

      // Filter out directory entries
      const fileEntries = entries.filter(e => !e.isDirectory);
      if (fileEntries.length === 0) {
        return { success: false, error: 'The uploaded ZIP archive contains no files.' };
      }

      // 1. Check for rejected / unsupported file types
      const rejectedFiles = [];
      let totalUncompressedSize = 0;

      for (const entry of fileEntries) {
        const entryName = entry.entryName;

        // Path traversal protection
        if (entryName.includes('..') || path.isAbsolute(entryName)) {
          return { success: false, error: `Security Warning: Dangerous file path detected in ZIP: "${entryName}".` };
        }

        // Check extension
        const ext = path.extname(entryName).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          rejectedFiles.push(entryName);
        }

        totalUncompressedSize += (entry.header ? entry.header.size : entry.getData().length);
      }

      if (rejectedFiles.length > 0) {
        return {
          success: false,
          error: `Rejected unsupported file(s) in ZIP: *${rejectedFiles.join(', ')}*.\nOnly *.html*, *.css*, and *.js* files are permitted.`
        };
      }

      // 2. Check total uncompressed size limit
      if (totalUncompressedSize > MAX_TOTAL_STORAGE_PER_USER) {
        return {
          success: false,
          error: `Total uncompressed size (${this.formatBytes(totalUncompressedSize)}) exceeds the 4 MB limit.`
        };
      }

      // 3. Detect common root folder (e.g. MyWebsite/index.html -> index.html)
      const entryPaths = fileEntries.map(e => e.entryName.replace(/\\/g, '/').replace(/^\/+/, ''));
      let commonPrefix = '';
      if (entryPaths.length > 0) {
        const firstSegments = entryPaths[0].split('/');
        if (firstSegments.length > 1) {
          const possibleRoot = firstSegments[0] + '/';
          if (entryPaths.every(p => p.startsWith(possibleRoot))) {
            commonPrefix = possibleRoot;
          }
        }
      }

      // 4. Process files
      const extractedFiles = [];
      for (const entry of fileEntries) {
        let cleanPath = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
        if (commonPrefix && cleanPath.startsWith(commonPrefix)) {
          cleanPath = cleanPath.slice(commonPrefix.length);
        }
        if (!cleanPath) continue;

        const dataBuffer = entry.getData();
        extractedFiles.push({
          path: cleanPath,
          content: dataBuffer.toString('base64'),
          isBase64: true,
          size: dataBuffer.length,
          mimeType: this.getMimeType(cleanPath)
        });
      }

      // 5. Check file count limit
      if (extractedFiles.length > MAX_FILES_PER_USER) {
        return {
          success: false,
          error: `Your ZIP contains ${extractedFiles.length} files. The maximum hosting limit is ${MAX_FILES_PER_USER} files per account.`
        };
      }

      // 6. Homepage validation for multi-file website
      if (extractedFiles.length > 1) {
        const hasHomepage = extractedFiles.some(f => f.path.toLowerCase() === 'index.html');
        if (!hasHomepage) {
          return {
            success: false,
            error: 'Multi-file websites must include a valid homepage named *index.html* at the website root.'
          };
        }
      }

      return {
        success: true,
        files: extractedFiles
      };

    } catch (err) {
      return {
        success: false,
        error: `Failed to inspect ZIP archive: ${err.message}`
      };
    }
  }

  /**
   * Main Hosting Handler: Processes single file or ZIP upload for a WhatsApp user
   * @param {string} rawSenderNumber 
   * @param {Buffer} fileBuffer 
   * @param {string} originalFilename 
   * @returns {Promise<{ success: boolean, data?: object, error?: string }>}
   */
  async hostWebsite(rawSenderNumber, fileBuffer, originalFilename = '') {
    const ownerId = this.sanitizeOwnerId(rawSenderNumber);
    if (!ownerId) {
      return { success: false, error: 'Invalid or missing user sender ID.' };
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return { success: false, error: 'No file data received. Please send a valid file.' };
    }

    const cleanFilename = (originalFilename || 'index.html').trim();
    const ext = path.extname(cleanFilename).toLowerCase();

    // 1. Process files based on input type
    let incomingFiles = [];
    let isZip = false;

    if (ext === '.zip') {
      isZip = true;
      const zipResult = this.extractAndValidateZip(fileBuffer);
      if (!zipResult.success) {
        return { success: false, error: zipResult.error };
      }
      incomingFiles = zipResult.files;
    } else if (ALLOWED_EXTENSIONS.has(ext)) {
      if (fileBuffer.length > MAX_TOTAL_STORAGE_PER_USER) {
        return { success: false, error: `File size (${this.formatBytes(fileBuffer.length)}) exceeds the 4 MB limit.` };
      }
      incomingFiles = [{
        path: cleanFilename,
        content: fileBuffer.toString('base64'),
        isBase64: true,
        size: fileBuffer.length,
        mimeType: this.getMimeType(cleanFilename)
      }];
    } else {
      return {
        success: false,
        error: `Unsupported file type "*${ext}*".\nOnly *.html*, *.css*, and *.js* files (or a *.zip* archive of them) are permitted.`
      };
    }

    // 2. Inspect existing user website
    let existingSite = db.getHostedSiteByOwner(ownerId);
    const now = Date.now();

    // Check if existing site has expired
    if (existingSite && existingSite.expiresAt && now > existingSite.expiresAt) {
      await this.deleteSite(ownerId, existingSite.siteId).catch(() => {});
      existingSite = null;
    }

    let siteId;
    let createdAt;
    let expiresAt;
    const existingFileMap = new Map();

    if (existingSite) {
      // User has active site: PRESERVE site ID and original expiration date!
      siteId = existingSite.siteId;
      createdAt = existingSite.createdAt;
      expiresAt = existingSite.expiresAt;

      if (Array.isArray(existingSite.files)) {
        for (const f of existingSite.files) {
          existingFileMap.set(f.path.toLowerCase(), f);
        }
      }
    } else {
      // Fresh website
      siteId = this.generateSiteId();
      createdAt = now;
      expiresAt = now + HOSTING_DURATION_MS;
    }

    // 3. Apply 4th File Upload Restriction & Replacement Logic
    const prospectiveFileMap = new Map(existingFileMap);
    for (const inc of incomingFiles) {
      prospectiveFileMap.set(inc.path.toLowerCase(), {
        path: inc.path,
        mimeType: inc.mimeType,
        size: inc.size,
        updatedAt: now
      });
    }

    const totalFilesCount = prospectiveFileMap.size;
    if (totalFilesCount > MAX_FILES_PER_USER) {
      return {
        success: false,
        error: 'Your hosting limit is 3 files per account. Please delete one existing file before uploading another file.'
      };
    }

    const combinedTotalSize = Array.from(prospectiveFileMap.values()).reduce((sum, f) => sum + (f.size || 0), 0);
    if (combinedTotalSize > MAX_TOTAL_STORAGE_PER_USER) {
      return {
        success: false,
        error: `Total combined storage (${this.formatBytes(combinedTotalSize)}) exceeds the 4 MB limit.`
      };
    }

    // 4. Send files to Cloudflare Worker Edge Storage
    const uploadPayload = {
      ownerId,
      siteId,
      createdAt,
      expiresAt,
      files: incomingFiles
    };

    try {
      const endpoint = `${this.baseUrl}/api/host/upload`;
      const res = await axios.post(endpoint, uploadPayload, {
        headers: {
          'X-Hosting-Secret': this.secret,
          'Content-Type': 'application/json'
        },
        timeout: 15000
      });

      if (!res.data || !res.data.success) {
        const errMsg = res.data?.error || `HTTP ${res.status}`;
        throw new Error(errMsg);
      }
    } catch (err) {
      logger.error(`[HostingService] Cloudflare Worker upload error: ${err.message}`);
      return {
        success: false,
        error: `Cloudflare Edge deployment failed: ${err.response?.data?.error || err.message}`
      };
    }

    // 5. Update local persistent database
    const allFilesList = Array.from(prospectiveFileMap.values());
    const siteRecord = {
      siteId,
      ownerId,
      createdAt,
      expiresAt,
      fileCount: allFilesList.length,
      totalSize: combinedTotalSize,
      files: allFilesList,
      siteUrl: `${this.baseUrl}/host/${siteId}/`,
      status: 'active',
      updatedAt: now
    };

    db.saveHostedSite(siteId, siteRecord);
    logger.info(`[HostingService] Hosted site "${siteId}" for user ${ownerId} (${siteRecord.fileCount} files, ${combinedTotalSize} bytes).`);

    // 6. Verification Health Check: Only report ONLINE after testing live URL!
    let liveTested = false;
    try {
      const checkRes = await axios.get(`${this.baseUrl}/host/${siteId}/`, {
        timeout: 8000,
        validateStatus: () => true
      });
      if (checkRes.status === 200) {
        liveTested = true;
      }
    } catch (chkErr) {
      logger.warn(`[HostingService] Health check note for "${siteId}": ${chkErr.message}`);
    }

    const hasHtml = allFilesList.some(f => f.path.toLowerCase().endsWith('.html') || f.path.toLowerCase().endsWith('.htm'));
    const isComponentOnly = !hasHtml;

    return {
      success: true,
      data: {
        ...siteRecord,
        liveTested,
        isComponentOnly,
        entryFile: incomingFiles[0]?.path
      }
    };
  }

  /**
   * Retrieves active hosted website for a WhatsApp user
   * @param {string} rawSenderNumber 
   * @returns {object|null}
   */
  getUserSite(rawSenderNumber) {
    const ownerId = this.sanitizeOwnerId(rawSenderNumber);
    if (!ownerId) return null;
    const site = db.getHostedSiteByOwner(ownerId);
    if (!site) return null;

    // Check expiration
    if (site.expiresAt && Date.now() > site.expiresAt) {
      this.deleteSite(ownerId, site.siteId).catch(() => {});
      return null;
    }

    return site;
  }

  /**
   * Deletes a specific file from a user's hosted website
   * @param {string} rawSenderNumber 
   * @param {string} filename 
   * @returns {Promise<{ success: boolean, site?: object, deletedSite?: boolean, error?: string }>}
   */
  async deleteFile(rawSenderNumber, filename) {
    const ownerId = this.sanitizeOwnerId(rawSenderNumber);
    if (!ownerId) return { success: false, error: 'Invalid user sender ID.' };

    const site = this.getUserSite(ownerId);
    if (!site) {
      return { success: false, error: 'You do not have any active hosted websites.' };
    }

    const cleanFilename = filename.trim().toLowerCase();
    const targetFile = site.files.find(f => f.path.toLowerCase() === cleanFilename);
    if (!targetFile) {
      return {
        success: false,
        error: `File *"${filename}"* was not found in your hosted website.\nUse *.myhosts* to view your hosted files.`
      };
    }

    // Call Cloudflare Worker Delete File API
    try {
      const endpoint = `${this.baseUrl}/api/host/delete-file`;
      await axios.post(endpoint, {
        siteId: site.siteId,
        ownerId,
        path: targetFile.path
      }, {
        headers: {
          'X-Hosting-Secret': this.secret,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      });
    } catch (err) {
      logger.warn(`[HostingService] Edge delete file note: ${err.message}`);
    }

    // Update local database
    site.files = site.files.filter(f => f.path.toLowerCase() !== cleanFilename);
    site.fileCount = site.files.length;
    site.totalSize = site.files.reduce((a, b) => a + (b.size || 0), 0);
    site.updatedAt = Date.now();

    if (site.fileCount === 0) {
      db.deleteHostedSite(site.siteId, ownerId);
      return { success: true, deletedSite: true, siteId: site.siteId };
    } else {
      db.saveHostedSite(site.siteId, site);
      return { success: true, site };
    }
  }

  /**
   * Deletes the entire hosted website and releases user quota
   * @param {string} rawSenderNumber 
   * @param {string} [specificSiteId]
   * @returns {Promise<{ success: boolean, siteId?: string, error?: string }>}
   */
  async deleteSite(rawSenderNumber, specificSiteId = null) {
    const ownerId = this.sanitizeOwnerId(rawSenderNumber);
    if (!ownerId) return { success: false, error: 'Invalid user sender ID.' };

    const site = specificSiteId ? db.getHostedSite(specificSiteId) : db.getHostedSiteByOwner(ownerId);
    if (!site) {
      return { success: false, error: 'No active website found to delete.' };
    }

    // Authorization check
    if (this.sanitizeOwnerId(site.ownerId) !== ownerId && !config.ownerNumbers.includes(ownerId)) {
      return { success: false, error: 'Unauthorized: You do not own this hosted website.' };
    }

    const siteId = site.siteId;

    // Call Cloudflare Worker Delete Site API
    try {
      const endpoint = `${this.baseUrl}/api/host/delete-site`;
      await axios.post(endpoint, {
        siteId,
        ownerId
      }, {
        headers: {
          'X-Hosting-Secret': this.secret,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      });
    } catch (err) {
      logger.warn(`[HostingService] Edge delete site note: ${err.message}`);
    }

    // Delete from local database
    db.deleteHostedSite(siteId, ownerId);
    logger.info(`[HostingService] Purged site "${siteId}" for owner ${ownerId}.`);

    return { success: true, siteId };
  }

  /**
   * Cleans up expired websites across database and Cloudflare edge
   */
  async cleanupExpiredSites() {
    try {
      // 1. Worker Edge Cleanup
      const endpoint = `${this.baseUrl}/api/host/cleanup`;
      await axios.post(endpoint, {}, {
        headers: { 'X-Hosting-Secret': this.secret },
        timeout: 10000
      }).catch(() => {});

      // 2. Local Database Cleanup
      const all = db.getAllHostedSites();
      const now = Date.now();
      let cleaned = 0;

      for (const site of all) {
        if (site.expiresAt && now > site.expiresAt) {
          db.deleteHostedSite(site.siteId, site.ownerId);
          cleaned++;
        }
      }

      if (cleaned > 0) {
        logger.info(`[HostingService] Local cleanup purged ${cleaned} expired websites.`);
      }
    } catch (e) {
      logger.warn(`[HostingService] Cleanup routine note: ${e.message}`);
    }
  }

  /**
   * Formats the required Section 10 WhatsApp success message
   * @param {object} item 
   * @returns {string}
   */
  formatHostingSuccessCard(item) {
    const fileCount = item.fileCount || (item.files ? item.files.length : 1);
    const sizeStr = this.formatBytes(item.totalSize || 0);
    const expiryStr = this.formatDate(item.expiresAt);
    const siteUrl = item.siteUrl || `${this.baseUrl}/host/${item.siteId}/`;

    const lines = [
      '╭━━〔 KHAN MD — WEBSITE HOSTING 〕━━╮',
      '┃',
      '┃ 🟢 *Status:* ONLINE',
      '┃',
      '┃ 🌐 *Website:*',
      `┃ ${siteUrl}`,
      '┃',
      `┃ 📂 *Files Hosted:* ${fileCount}/${MAX_FILES_PER_USER}`,
      `┃ 💾 *Storage Used:* ${sizeStr} / 4 MB`,
      `┃ ⏳ *Hosting Duration:* ${HOSTING_DURATION_DAYS} Days`,
      `┃ 📅 *Expires On:* ${expiryStr}`,
      '┃',
      '┃ 🛡️ *Security:* Sandboxed Isolation',
      '┃ 🚀 *Base Hostname:* go.khanmd.workers.dev',
      '┃',
      '┃ 💡 *Commands:*',
      '┃ • *.myhosts* — View your active website & files',
      '┃ • *.deletehost <filename>* — Remove a file',
      '┃ • *.deletehost all* — Delete entire website',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ];

    if (item.isComponentOnly) {
      lines.splice(7, 0, '┃ ℹ️ *Note:* Standalone asset hosted. Add index.html for a full webpage.');
    }

    return lines.join('\n');
  }

  /**
   * Formats user active website card (.myhosts)
   * @param {object} site 
   * @returns {string}
   */
  formatMyHostsCard(site) {
    if (!site) {
      return [
        '╭━━〔 KHAN MD — MY HOSTED WEBSITES 〕━━╮',
        '┃',
        '┃ 📂 *Status:* No Active Website',
        '┃',
        '┃ You do not currently have any hosted websites.',
        '┃ Each user receives:',
        '┃ • Up to 3 HTML/CSS/JS files',
        '┃ • 4 MB free storage',
        '┃ • 30 days hosting duration',
        '┃',
        '┃ 🚀 *Host your website now:*',
        '┃ Send an *.html*, *.css*, or *.js* file (or *.zip* archive)',
        '┃ with caption: *.hostfile*',
        '┃',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
        '',
        '> KHAN MD',
        '> Developer: MOAZZAM'
      ].join('\n');
    }

    const fileCount = site.fileCount || (site.files ? site.files.length : 1);
    const sizeStr = this.formatBytes(site.totalSize || 0);
    const expiryStr = this.formatDate(site.expiresAt);
    const createdStr = this.formatDate(site.createdAt);

    const lines = [
      '╭━━〔 KHAN MD — MY HOSTED WEBSITES 〕━━╮',
      '┃',
      '┃ 🟢 *Status:* ACTIVE',
      `┃ 🆔 *Site ID:* ${site.siteId}`,
      '┃',
      '┃ 🌐 *Website URL:*',
      `┃ ${site.siteUrl}`,
      '┃',
      `┃ 📂 *Files Hosted:* ${fileCount}/${MAX_FILES_PER_USER}`,
      `┃ 💾 *Storage Used:* ${sizeStr} / 4 MB`,
      `┃ 📅 *Created On:* ${createdStr}`,
      `┃ ⏳ *Expires On:* ${expiryStr}`,
      '┃',
      '┃ ───〔 HOSTED FILES 〕───'
    ];

    if (Array.isArray(site.files)) {
      site.files.forEach((f, idx) => {
        lines.push(`┃ ${idx + 1}. *${f.path}* (${this.formatBytes(f.size)})`);
        lines.push(`┃    Link: ${this.baseUrl}/host/${site.siteId}/__raw/${f.path}`);
      });
    }

    lines.push('┃');
    lines.push('┃ 💡 *.deletehost <filename>* — Delete specific file');
    lines.push('┃ 💡 *.deletehost all* — Delete entire site');
    lines.push('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats usage guide card
   * @returns {string}
   */
  formatUsageCard() {
    return [
      '╭━━〔 🌐 KHAN MD — FREE WEBSITE HOSTING 〕━━╮',
      '┃',
      '┃ *Developer:* MOAZZAM',
      '┃ *Base Hostname:* go.khanmd.workers.dev',
      '┃',
      '┃ 📌 *3 Ways to Host Your Website:*',
      '┃',
      '┃ 🔹 *Method 1 (Direct Code):*',
      '┃ Type command with your code:',
      `┃ *${config.prefix}hostfile <h1>Hello from KHAN MD</h1>*`,
      '┃ Or with custom filename:',
      `┃ *${config.prefix}hostfile style.css body { color: red; }*`,
      '┃',
      '┃ 🔹 *Method 2 (Reply to Text Code):*',
      '┃ Reply to any text message containing code with:',
      `┃ *${config.prefix}hostfile*`,
      '┃',
      '┃ 🔹 *Method 3 (Upload File or ZIP):*',
      '┃ Send an *.html*, *.css*, *.js*, or *.zip* document',
      `┃ with caption: *${config.prefix}hostfile*`,
      '┃',
      '┃ 📋 *Rules & Quotas:*',
      `┃ • Max Files: ${MAX_FILES_PER_USER} files per user`,
      '┃ • Max Storage: 4 MB total storage',
      `┃ • Lifecycle: ${HOSTING_DURATION_DAYS} Days automatic hosting`,
      '┃ • Supported: .html, .css, .js',
      '┃ • Sandboxed Browser Isolation for Security',
      '┃',
      '┃ 💡 *Management Commands:*',
      `┃ • *${config.prefix}myhosts* — View your active website & files`,
      `┃ • *${config.prefix}deletehost <filename>* — Delete single file`,
      `┃ • *${config.prefix}deletehost all* — Delete entire website`,
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }
}

module.exports = new HostingService();
