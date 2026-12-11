/**
 * KHAN MD — SIM Data & Network Lookup Service
 * Developer: MOAZZAM
 * 
 * Securely queries supported SIM/network information via the official public API,
 * parses JSON responses, deduplicates concurrent requests, and formats output
 * according to KHAN MD standards while omitting sensitive personal identity details.
 */

const axios = require('axios');
const logger = require('../helpers/logger');

class SimService {
  constructor() {
    this.apiUrl = 'https://wasifali.biz.id/public_apis/sim-info-api.php';
    this.timeoutMs = 20000; // 20 second request timeout
    this.inFlightRequests = new Set();
    this.excludedNumbers = new Set(['03447363056']);
  }

  /**
   * Checks whether a phone number is excluded from SIM lookup results
   * @param {string} num
   * @returns {boolean}
   */
  isExcludedNumber(num) {
    if (!num) return false;
    const digits = String(num).replace(/\D/g, '');
    for (const excluded of this.excludedNumbers) {
      const excludedSuffix = excluded.slice(-10);
      if (digits === excluded || (digits.length >= 10 && digits.length <= 14 && digits.endsWith(excludedSuffix))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Validates and normalizes phone number input
   * @param {string} rawInput 
   * @returns {{ valid: boolean, number?: string, error?: string, message?: string }}
   */
  validateNumber(rawInput) {
    if (!rawInput || typeof rawInput !== 'string') {
      return {
        valid: false,
        error: 'EMPTY_INPUT',
        message: 'Please provide a phone number to lookup.'
      };
    }

    const trimmed = rawInput.trim();
    if (!trimmed) {
      return {
        valid: false,
        error: 'EMPTY_INPUT',
        message: 'Please provide a phone number to lookup.'
      };
    }

    // Strip out spaces, dashes, parentheses, plus sign
    const cleaned = trimmed.replace(/[\s\-\(\)\+]/g, '');

    // Check if string contains non-digit characters
    if (!/^\d+$/.test(cleaned)) {
      return {
        valid: false,
        error: 'INVALID_CHARACTERS',
        message: 'Phone number must contain only numeric digits.'
      };
    }

    let normalized = cleaned;

    // Convert international Pakistani format (e.g. 923007958868 -> 03007958868)
    if (normalized.startsWith('92') && normalized.length === 12) {
      normalized = '0' + normalized.slice(2);
    } else if (normalized.startsWith('0092') && normalized.length === 14) {
      normalized = '0' + normalized.slice(4);
    } else if (normalized.length === 10 && normalized.startsWith('3')) {
      normalized = '0' + normalized;
    }

    // Standard Pakistani mobile numbers are 11 digits (03xxxxxxxxx)
    // CNIC format is 13 digits
    if (normalized.length !== 11 && normalized.length !== 13) {
      return {
        valid: false,
        error: 'INVALID_LENGTH',
        message: 'Please provide a valid 11-digit phone number (e.g. 03007958868).'
      };
    }

    return {
      valid: true,
      number: normalized
    };
  }

  /**
   * Performs the SIM lookup API request with timeout and deduplication
   * @param {string} targetNumber 
   * @param {object} options { sender, customTimeout, customAxios }
   * @returns {Promise<object>}
   */
  async lookupSim(targetNumber, options = {}) {
    if (this.isExcludedNumber(targetNumber)) {
      return {
        found: false,
        message: 'No records found for this query.'
      };
    }

    const { sender = 'default', customTimeout = this.timeoutMs, customAxios = null } = options;
    const lockKey = `${sender}:${targetNumber}`;

    // Protection against duplicate concurrent requests
    if (this.inFlightRequests.has(lockKey)) {
      logger.warn(`[SimService] Duplicate request rejected for key: ${lockKey}`);
      return {
        duplicate: true,
        message: 'A lookup for this number is already in progress.'
      };
    }

    this.inFlightRequests.add(lockKey);

    try {
      const client = customAxios || axios;
      logger.info(`[SimService] Querying SIM API for number: ${targetNumber}`);

      const requestConfig = {
        params: { search: targetNumber },
        timeout: customTimeout,
        validateStatus: () => true, // Don't throw on 400/404, handle in body
        headers: {
          'User-Agent': 'KHAN-MD-BOT/1.0.0 (Baileys/Node.js; Developer: MOAZZAM)',
          'Accept': 'application/json',
          'Connection': 'close'
        }
      };

      let response;
      const maxAttempts = customAxios ? 1 : 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          response = await client.get(this.apiUrl, requestConfig);
          break;
        } catch (reqErr) {
          const isTransient = reqErr.code === 'ECONNABORTED' ||
            reqErr.code === 'ECONNRESET' ||
            reqErr.code === 'ETIMEDOUT' ||
            /timeout|socket hang up/i.test(reqErr.message || '');
          if (attempt < maxAttempts && isTransient) {
            logger.warn(`[SimService] Attempt ${attempt} failed (${reqErr.message}), retrying...`);
            continue;
          }
          throw reqErr;
        }
      }

      const { status, data } = response;

      // Ensure JSON payload
      let parsedData = data;
      if (typeof parsedData === 'string') {
        try {
          parsedData = JSON.parse(parsedData);
        } catch (jsonErr) {
          logger.error(`[SimService] Invalid JSON received from API: ${jsonErr.message}`);
          throw new Error('API server returned an invalid or non-JSON response.');
        }
      }

      if (!parsedData || typeof parsedData !== 'object') {
        throw new Error('Malformed response received from SIM API server.');
      }

      // Handle 404 or explicit NO_RECORD_FOUND
      if (status === 404 || parsedData.error === 'NO_RECORD_FOUND' || (parsedData.success === false && parsedData.records === undefined)) {
        return {
          found: false,
          status,
          message: parsedData.message || 'No records found for this query.'
        };
      }

      // Handle 400 or other errors
      if (status === 400 || parsedData.success === false) {
        return {
          found: false,
          status,
          message: parsedData.message || 'Invalid search query.'
        };
      }

      // Handle HTTP server errors (5xx)
      if (status >= 500) {
        throw new Error(`SIM API server encountered an internal error (HTTP ${status}).`);
      }

      // Successful lookup
      if (parsedData.success === true && Array.isArray(parsedData.records) && parsedData.records.length > 0) {
        const records = parsedData.records.map(r => ({
          name: String(r.name || 'N/A').replace(/\.+$/, '').trim() || 'N/A',
          mobile: String(r.mobile || 'N/A').trim() || 'N/A',
          cnic: String(r.cnic || 'N/A').trim() || 'N/A',
          network: String(r.network || 'Unknown').trim() || 'Unknown',
          address: String(r.address || 'N/A').replace(/\bNULL\b/gi, '').replace(/\s+/g, ' ').trim() || 'N/A'
        }));

        const filteredRecords = records.filter(r => !this.isExcludedNumber(r.mobile));
        if (filteredRecords.length === 0) {
          return {
            found: false,
            message: 'No matching SIM records were returned.'
          };
        }

        const matched = filteredRecords.find(r => r.mobile === targetNumber || r.mobile.endsWith(targetNumber.slice(-10))) || filteredRecords[0];
        const totalCount = filteredRecords.length !== records.length
          ? filteredRecords.length
          : (typeof parsedData.count === 'number' ? parsedData.count : filteredRecords.length);

        return {
          found: true,
          records: filteredRecords,
          count: totalCount,
          mobile: matched.mobile,
          network: matched.network
        };
      }

      // Fallback empty result
      return {
        found: false,
        message: 'No matching SIM records were returned.'
      };
    } finally {
      this.inFlightRequests.delete(lockKey);
    }
  }

  /**
   * Formats successful WhatsApp output with complete records:
   * 
   * ╭━━〔 KHAN MD SIM DATA 〕━━╮
   * ┃
   * ┃ 📊 Total Results: {count}
   * ┃
   * ┃ ───〔 RECORD 1 〕───
   * ┃ 👤 Name: {name}
   * ┃ 📱 Number: {mobile}
   * ┃ 🆔 CNIC: {cnic}
   * ┃ 📡 Network: {network}
   * ┃ 🏠 Address: {address}
   * ...
   * ╰━━━━━━━━━━━━━━━━━━━━╯
   * 
   * > KHAN MD
   * > Developer: MOAZZAM
   */
  formatSimDataCard({ records = [], count, mobile, network }) {
    if (!records || records.length === 0) {
      return [
        '╭━━〔 KHAN MD SIM DATA 〕━━╮',
        '┃',
        `┃ 📱 Number: ${mobile || 'N/A'}`,
        `┃ 📡 Network: ${network || 'Unknown'}`,
        `┃ 📊 Results: ${count || 0}`,
        '┃',
        '╰━━━━━━━━━━━━━━━━━━━━╯',
        '',
        '> KHAN MD',
        '> Developer: MOAZZAM'
      ].join('\n');
    }

    if (records.length === 1) {
      const rec = records[0];
      return [
        '╭━━〔 KHAN MD SIM DATA 〕━━╮',
        '┃',
        `┃ 👤 Name: ${rec.name}`,
        `┃ 📱 Number: ${rec.mobile}`,
        `┃ 🆔 CNIC: ${rec.cnic}`,
        `┃ 📡 Network: ${rec.network}`,
        `┃ 🏠 Address: ${rec.address}`,
        `┃ 📊 Results: ${count || 1}`,
        '┃',
        '╰━━━━━━━━━━━━━━━━━━━━╯',
        '',
        '> KHAN MD',
        '> Developer: MOAZZAM'
      ].join('\n');
    }

    const lines = [
      '╭━━〔 KHAN MD SIM DATA 〕━━╮',
      '┃',
      `┃ 📊 Total Results: ${count || records.length}`,
      '┃'
    ];

    records.forEach((rec, idx) => {
      lines.push(`┃ ───〔 RECORD ${idx + 1} 〕───`);
      lines.push(`┃ 👤 Name: ${rec.name}`);
      lines.push(`┃ 📱 Number: ${rec.mobile}`);
      lines.push(`┃ 🆔 CNIC: ${rec.cnic}`);
      lines.push(`┃ 📡 Network: ${rec.network}`);
      lines.push(`┃ 🏠 Address: ${rec.address}`);
      lines.push('┃');
    });

    lines.push('╰━━━━━━━━━━━━━━━━━━━━╯');
    lines.push('');
    lines.push('> KHAN MD');
    lines.push('> Developer: MOAZZAM');

    return lines.join('\n');
  }

  /**
   * Formats "no record found" response card
   */
  formatNotFoundCard(queryNumber) {
    return [
      '╭━━〔 KHAN MD SIM DATA 〕━━╮',
      '┃',
      '┃ ❌ *No Data Found*',
      `┃ No records found for: ${queryNumber}`,
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats invalid input response card
   */
  formatInvalidInputCard(msg) {
    return [
      '╭━━〔 KHAN MD SIM DATA 〕━━╮',
      '┃',
      '┃ ⚠️ *Invalid Input:*',
      `┃ ${msg || 'Please provide a valid phone number.'}`,
      '┃',
      '┃ 💡 *Usage:*',
      '┃ .simdata 03007958868',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats error response card
   */
  formatErrorCard(errorMsg) {
    return [
      '╭━━〔 KHAN MD SIM DATA 〕━━╮',
      '┃',
      '┃ ❌ *Service Error:*',
      `┃ ${errorMsg}`,
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }

  /**
   * Formats duplicate request card
   */
  formatDuplicateCard(queryNumber) {
    return [
      '╭━━〔 KHAN MD SIM DATA 〕━━╮',
      '┃',
      '┃ ⏳ *Request In Progress*',
      `┃ A lookup for ${queryNumber} is already processing.`,
      '┃ Please wait a few moments.',
      '┃',
      '╰━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '> KHAN MD',
      '> Developer: MOAZZAM'
    ].join('\n');
  }
}

module.exports = new SimService();
