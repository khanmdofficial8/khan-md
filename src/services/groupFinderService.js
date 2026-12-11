/**
 * KHAN MD — Group ID Finder Service
 * Developer: MOAZZAM
 * 
 * Fetches, caches, paginates and formats real WhatsApp Group metadata and JIDs
 * for the connected WhatsApp account using Baileys sock.groupFetchAllParticipating().
 */

const logger = require('../helpers/logger');

class GroupFinderService {
  constructor() {
    this.cache = null;
    this.cacheTime = 0;
    this.cacheTtlMs = 30 * 1000; // 30-second short-lived cache
    this.defaultPageSize = 10;
  }

  /**
   * Clears the current group cache
   */
  clearCache() {
    this.cache = null;
    this.cacheTime = 0;
  }

  /**
   * Retrieves all groups the authenticated account participates in from WhatsApp
   * @param {object} sock - Active authenticated Baileys socket
   * @param {object} options - Options { forceRefresh, timeoutMs }
   * @returns {Promise<Array<{ id: string, subject: string, participantsCount: number }>>}
   */
  async fetchAllGroups(sock, options = {}) {
    const { forceRefresh = false, timeoutMs = 15000 } = options;

    const now = Date.now();
    if (!forceRefresh && this.cache && (now - this.cacheTime < this.cacheTtlMs)) {
      logger.debug(`[GroupFinderService] Returning ${this.cache.length} groups from active cache.`);
      return this.cache;
    }

    if (!sock) {
      throw new Error('WhatsApp connection is not ready or disconnected.');
    }

    if (typeof sock.groupFetchAllParticipating !== 'function') {
      throw new Error('Baileys group fetching method (groupFetchAllParticipating) is not available.');
    }

    // Query Baileys groupFetchAllParticipating with timeout guard
    const fetchPromise = sock.groupFetchAllParticipating();
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('WhatsApp group metadata request timed out.')), timeoutMs);
    });

    const rawResult = await Promise.race([fetchPromise, timeoutPromise]);

    if (!rawResult || typeof rawResult !== 'object') {
      this.cache = [];
      this.cacheTime = now;
      return [];
    }

    // Extract valid groups
    const groupEntries = Object.entries(rawResult);
    const groups = [];

    for (const [keyJid, metadata] of groupEntries) {
      const id = (metadata && metadata.id) || keyJid;
      if (!id || typeof id !== 'string' || !id.endsWith('@g.us')) {
        continue;
      }

      const rawSubject = metadata?.subject || '';
      const subject = rawSubject.trim() || 'Unnamed WhatsApp Group';
      const participantsCount = Array.isArray(metadata?.participants)
        ? metadata.participants.length
        : (metadata?.size || 0);

      groups.push({
        id,
        subject,
        participantsCount,
        creation: metadata?.creation || null,
        owner: metadata?.owner || metadata?.subjectOwner || null,
        desc: metadata?.desc || ''
      });
    }

    // Sort alphabetically by group name (case-insensitive)
    groups.sort((a, b) => a.subject.localeCompare(b.subject, undefined, { sensitivity: 'base' }));

    this.cache = groups;
    this.cacheTime = now;
    logger.info(`[GroupFinderService] Successfully fetched and cached ${groups.length} participating group(s).`);

    return groups;
  }

  /**
   * Formats the list of groups into the stylish KHAN MD layout with pagination
   * @param {object} param0
   * @returns {string}
   */
  formatGroupList({ groups = [], page = 1, pageSize = this.defaultPageSize }) {
    const totalGroups = groups.length;

    // Header
    const lines = [
      '╭━━〔 KHAN MD 〕━━╮',
      '┃ 👥 GROUP INFORMATION',
      '┃'
    ];

    if (totalGroups === 0) {
      lines.push('┃ Total Groups: 0');
      lines.push('┃');
      lines.push('┃ No WhatsApp groups were found for the connected account.');
      lines.push('╰━━━━━━━━━━━━━━━━╯');
      lines.push('⚡ POWERED BY MOAZZAM');
      return lines.join('\n');
    }

    const totalPages = Math.ceil(totalGroups / pageSize);
    const requestedPage = Math.max(1, Math.min(page, totalPages));
    const startIndex = (requestedPage - 1) * pageSize;
    const endIndex = Math.min(startIndex + pageSize, totalGroups);
    const currentSlice = groups.slice(startIndex, endIndex);

    lines.push(`┃ Total Groups: ${totalGroups}`);
    if (totalPages > 1) {
      lines.push(`┃ Page: ${requestedPage}/${totalPages}`);
    }
    lines.push('┃');

    currentSlice.forEach((group, index) => {
      const itemNumber = startIndex + index + 1;
      lines.push(`┃ ${itemNumber}. ${group.subject}`);
      lines.push(`┃ ID: ${group.id}`);
      lines.push('┃');
    });

    lines.push('╰━━━━━━━━━━━━━━━━╯');

    if (totalPages > 1) {
      if (requestedPage < totalPages) {
        lines.push(`💡 Tip: Use *.groupid ${requestedPage + 1}* to view next page.`);
      } else {
        lines.push(`💡 Tip: Use *.groupid 1* to view first page.`);
      }
      lines.push('');
    }

    lines.push('⚡ POWERED BY MOAZZAM');
    return lines.join('\n');
  }
}

module.exports = new GroupFinderService();
