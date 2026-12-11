const db = require('../database/index');
const logger = require('../helpers/logger');
const permissions = require('../core/permissions');
const { formatCard } = require('../helpers/formatters');

class SecurityService {
  constructor() {
    // Initial prohibited words and phrases as explicitly specified
    this.defaultBadwords = [
      'mc',
      'bc',
      'tmkc',
      'tmk',
      'madarchod',
      'gandu',
      'mkl',
      'bkl',
      'fuck u',
      'fuck you',
      'bhen chod',
      'bhenchod',
      'behenchod',
      'loda'
    ];

    // Additional common offensive variations
    this.secondaryBadwords = [
      'fuck',
      'fucking',
      'bhosdike',
      'chutiya',
      'harami'
    ];

    // Cache of processed message IDs to guarantee single-pass processing
    this.processedMessageIds = new Set();
    this.maxCacheSize = 4000;

    // In-memory message tracking for spam detection: key: `${groupJid}:${senderNumber}` -> array of message objects
    this.spamTracker = new Map();

    // Incident cooldown tracker to prevent multiple warnings during a single burst: key: `${groupJid}:${senderNumber}` -> timestamp
    this.spamIncidentCooldown = new Map();

    // Compile regex patterns for fast, robust matching
    this.compiledBadwordPatterns = this.compileBadwords(this.defaultBadwords.concat(this.secondaryBadwords));
  }

  /**
   * Normalizes Unicode, removes zero-width characters, accents and converts to lowercase
   * @param {string} text
   * @returns {string}
   */
  normalizeText(text) {
    if (!text || typeof text !== 'string') return '';
    return text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '') // strip diacritics
      .replace(/[\u200B-\u200D\uFEFF]/g, '') // strip zero-width characters
      .toLowerCase();
  }

  /**
   * Compiles words and phrases into boundary-aware regex patterns that match punctuation and spacing variations
   * while strictly preventing false positives inside innocent words (e.g. "abc", "document", "loading").
   * @param {string[]} words
   * @returns {Array<{ word: string, regex: RegExp }>}
   */
  compileBadwords(words) {
    return words.map(w => {
      const trimmed = w.trim().toLowerCase();
      // Handle multi-word phrases (e.g. "fuck you", "bhen chod")
      const parts = trimmed.split(/\s+/);
      let patternStr = '';

      if (parts.length > 1) {
        // Multi-word phrase: match each part with internal punctuation/spaces, separated by whitespace/punctuation
        const partPatterns = parts.map(p => {
          return p.split('').map(ch => {
            return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          }).join('[\\s._\\-*~]*');
        });
        patternStr = partPatterns.join('[\\s._\\-*~]+');
      } else {
        // Single word or acronym (e.g. "mc", "bc", "tmkc", "gandu", "loda")
        patternStr = trimmed.split('').map(ch => {
          return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }).join('[\\s._\\-*~]*');
      }

      // Strict word boundaries: must be preceded and followed by non-alphanumeric character or string boundary
      const fullRegex = new RegExp(`(^|[^a-zA-Z0-9])${patternStr}([^a-zA-Z0-9]|$)`, 'i');
      return { word: trimmed, regex: fullRegex };
    });
  }

  /**
   * Checks whether a given text violates the bad words filter
   * @param {string} rawText
   * @param {string[]} customWords - optional group-specific custom words
   * @returns {{ detected: boolean, matchedWord: string }}
   */
  checkBadword(rawText, customWords = []) {
    if (!rawText || typeof rawText !== 'string') return { detected: false, matchedWord: '' };

    const normalized = this.normalizeText(rawText);

    // Check default compiled patterns
    for (const item of this.compiledBadwordPatterns) {
      if (item.regex.test(normalized)) {
        return { detected: true, matchedWord: item.word };
      }
    }

    // Check custom group words
    if (Array.isArray(customWords) && customWords.length > 0) {
      const customCompiled = this.compileBadwords(customWords);
      for (const item of customCompiled) {
        if (item.regex.test(normalized)) {
          return { detected: true, matchedWord: item.word };
        }
      }
    }

    return { detected: false, matchedWord: '' };
  }

  /**
   * Checks whether a message contains prohibited links
   * @param {string} rawText
   * @param {string[]} trustedDomains - domains exempted by group admins
   * @returns {{ detected: boolean, link: string }}
   */
  checkLink(rawText, trustedDomains = []) {
    if (!rawText || typeof rawText !== 'string') return { detected: false, link: '' };

    const text = rawText.trim();

    // 1. WhatsApp Group Invites: chat.whatsapp.com/... or wa.me/... invite URLs
    const waGroupRegex = /(?:chat\.whatsapp\.com\/[A-Za-z0-9_-]{15,})|(?:wa\.me\/[A-Za-z0-9_/-]{10,})/i;
    const waMatch = text.match(waGroupRegex);
    if (waMatch) {
      return { detected: true, link: waMatch[0] };
    }

    // 2. Standard HTTP / HTTPS URLs (e.g. http://example.com, https://site.org/page)
    const urlRegex = /(https?:\/\/[^\s]+)/i;
    const urlMatch = text.match(urlRegex);
    if (urlMatch) {
      const foundUrl = urlMatch[0];
      // Check if URL belongs to a trusted domain
      const isTrusted = (trustedDomains || []).some(domain => {
        return foundUrl.toLowerCase().includes(domain.toLowerCase());
      });
      if (!isTrusted) {
        return { detected: true, link: foundUrl };
      }
    }

    // 3. www. links
    const wwwRegex = /(www\.[a-zA-Z0-9\-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/i;
    const wwwMatch = text.match(wwwRegex);
    if (wwwMatch) {
      const foundUrl = wwwMatch[0];
      const isTrusted = (trustedDomains || []).some(domain => {
        return foundUrl.toLowerCase().includes(domain.toLowerCase());
      });
      if (!isTrusted) {
        return { detected: true, link: foundUrl };
      }
    }

    // 4. Disguised URLs (e.g. example[dot]com or example(dot)com)
    const disguisedRegex = /([a-zA-Z0-9\-]+(?:\[dot\]|\(dot\)|\s+dot\s+)[a-zA-Z]{2,}(?:\/[^\s]*)?)/i;
    const disguisedMatch = text.match(disguisedRegex);
    if (disguisedMatch) {
      return { detected: true, link: disguisedMatch[0] };
    }

    return { detected: false, link: '' };
  }

  /**
   * Tracks and detects spam (flooding or identical duplicate spam)
   * @param {string} groupJid
   * @param {string} senderNumber
   * @param {string} messageId
   * @param {string} body
   * @param {object} key - Baileys message key
   * @param {object} options - Configurable group thresholds
   * @returns {{ detected: boolean, type: string, offendingKeys: Array, isBurstCooldown: boolean }}
   */
  checkSpam(groupJid, senderNumber, messageId, body, key, options = {}) {
    const floodLimit = options.floodCount || 5;
    const floodWindowMs = options.floodWindowMs || 8000; // 5 messages within 8s
    const duplicateLimit = options.duplicateCount || 3;
    const duplicateWindowMs = options.duplicateWindowMs || 15000; // 3 identical within 15s
    const incidentCooldownMs = options.incidentCooldownMs || 10000; // 10s incident cooldown

    const trackKey = `${groupJid}:${senderNumber}`;
    const now = Date.now();

    // Check if member is currently in an active spam incident cooldown
    const lastIncident = this.spamIncidentCooldown.get(trackKey);
    if (lastIncident && (now - lastIncident) < incidentCooldownMs) {
      return {
        detected: true,
        type: 'burst_ongoing',
        offendingKeys: [key],
        isBurstCooldown: true
      };
    }

    // Retrieve or initialize history
    let history = this.spamTracker.get(trackKey) || [];

    // Append new message record
    history.push({
      id: messageId,
      body: (body || '').trim().toLowerCase(),
      timestamp: now,
      key
    });

    // Prune entries older than duplicateWindowMs
    history = history.filter(item => (now - item.timestamp) <= duplicateWindowMs);
    this.spamTracker.set(trackKey, history);

    // 1. Check for Rapid Message Flooding (>= floodLimit within floodWindowMs)
    const recentFloodItems = history.filter(item => (now - item.timestamp) <= floodWindowMs);
    if (recentFloodItems.length >= floodLimit) {
      this.spamIncidentCooldown.set(trackKey, now);
      return {
        detected: true,
        type: 'flood',
        offendingKeys: recentFloodItems.map(i => i.key),
        isBurstCooldown: false
      };
    }

    // 2. Check for Duplicate Identical Spam (>= duplicateLimit identical messages within duplicateWindowMs)
    const normalizedBody = (body || '').trim().toLowerCase();
    if (normalizedBody.length > 0) {
      const duplicateItems = history.filter(item => item.body === normalizedBody);
      if (duplicateItems.length >= duplicateLimit) {
        this.spamIncidentCooldown.set(trackKey, now);
        return {
          detected: true,
          type: 'duplicate',
          offendingKeys: duplicateItems.map(i => i.key),
          isBurstCooldown: false
        };
      }
    }

    return { detected: false, type: '', offendingKeys: [], isBurstCooldown: false };
  }

  /**
   * Retrieves active warnings for a member in a specific group
   * Supports both legacy number format and modern object format
   * @param {string} groupJid
   * @param {string} memberNumber
   * @returns {{ count: number, history: Array }}
   */
  getWarnings(groupJid, memberNumber) {
    try {
      const group = db.getGroup(groupJid);
      if (!group || !group.warnings) return { count: 0, history: [] };

      const entry = group.warnings[memberNumber];
      if (!entry) return { count: 0, history: [] };

      if (typeof entry === 'number') {
        return { count: entry, history: [] };
      }

      return {
        count: typeof entry.count === 'number' ? entry.count : 0,
        history: Array.isArray(entry.history) ? entry.history : []
      };
    } catch (e) {
      return { count: 0, history: [] };
    }
  }

  /**
   * Adds a warning strike to a member in a group, persisting across restarts
   * @param {string} groupJid
   * @param {string} memberNumber
   * @param {object} violation - { category, messageId, reason }
   * @returns {{ count: number, history: Array }}
   */
  addWarning(groupJid, memberNumber, violation = {}) {
    let result = { count: 1, history: [] };

    db.updateGroup(groupJid, g => {
      if (!g.warnings) g.warnings = {};

      const current = g.warnings[memberNumber];
      const currentCount = typeof current === 'number' ? current : (current?.count || 0);
      const currentHistory = Array.isArray(current?.history) ? current.history : [];

      const newCount = currentCount + 1;
      const newHistoryItem = {
        category: violation.category || 'moderation',
        reason: violation.reason || 'Group rule violation',
        messageId: violation.messageId || '',
        timestamp: Date.now()
      };

      const updated = {
        count: newCount,
        history: [...currentHistory, newHistoryItem]
      };

      g.warnings[memberNumber] = updated;
      result = updated;
    });

    return result;
  }

  /**
   * Resets all warnings for a member in a group
   * @param {string} groupJid
   * @param {string} memberNumber
   * @returns {boolean}
   */
  resetWarnings(groupJid, memberNumber) {
    let resetDone = false;
    db.updateGroup(groupJid, g => {
      if (g.warnings && g.warnings[memberNumber]) {
        delete g.warnings[memberNumber];
        resetDone = true;
      }
    });
    return resetDone;
  }

  /**
   * Deletes an offending message for everyone using Baileys API
   * @param {object} sock - Baileys socket
   * @param {string} groupJid
   * @param {object} key - Baileys message key
   * @returns {Promise<boolean>}
   */
  async deleteMessage(sock, groupJid, key) {
    try {
      if (!sock || typeof sock.sendMessage !== 'function' || !key) return false;
      await sock.sendMessage(groupJid, { delete: key });
      logger.info(`[SecurityService] Offending message ${key.id} deleted in ${groupJid}`);
      return true;
    } catch (err) {
      logger.warn(`[SecurityService] Could not delete message ${key.id}: ${err.message}`);
      return false;
    }
  }

  /**
   * Resolves target participant JID candidates from group metadata or number
   * Matches Phone Number (@s.whatsapp.net) and LID (@lid), stripping any :device indices
   * @param {Array} participants - group participants list
   * @param {string} senderJid - raw sender JID
   * @param {string} senderNumber - digits of sender phone number
   * @returns {string[]}
   */
  findParticipantJids(participants = [], senderJid = '', senderNumber = '') {
    const cleanSender = (senderNumber || '').replace(/[^0-9]/g, '');
    const knownIds = new Set();
    if (cleanSender) knownIds.add(cleanSender);
    if (senderJid) {
      const sDigits = senderJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
      if (sDigits) knownIds.add(sDigits);
    }

    // Include LID mappings if present
    const allKnown = permissions.resolveAllKnownIdentifiers(cleanSender || senderJid);
    for (const k of allKnown) {
      if (k) knownIds.add(k);
    }

    const candidateJids = [];

    // 1. Check exact match inside group participants metadata
    if (Array.isArray(participants) && participants.length > 0) {
      for (const p of participants) {
        const pId = p.id || '';
        const pDigits = pId.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        if (knownIds.has(pDigits)) {
          const cleanPId = pId.includes(':')
            ? pId.split(':')[0] + '@' + pId.split('@')[1]
            : pId;
          candidateJids.push(cleanPId);
        }
      }
    }

    // 2. Normalized sender JID
    if (senderJid) {
      const normSender = senderJid.includes(':')
        ? senderJid.split(':')[0] + '@' + senderJid.split('@')[1]
        : senderJid;
      candidateJids.push(normSender);
    }

    // 3. Fallback phone number JID
    if (cleanSender) {
      candidateJids.push(`${cleanSender}@s.whatsapp.net`);
    }

    // 4. Any mapped LID or phone number variants
    for (const id of knownIds) {
      candidateJids.push(`${id}@lid`);
      candidateJids.push(`${id}@s.whatsapp.net`);
    }

    // Deduplicate preserving order
    return [...new Set(candidateJids.filter(Boolean))];
  }

  /**
   * Removes a participant from a group using Baileys API with multi-candidate JID fallback
   * @param {object} sock - Baileys socket
   * @param {string} groupJid
   * @param {string|string[]} targetJids - single JID or array of candidate JIDs
   * @returns {Promise<{ success: boolean, removedJid?: string, error?: string }>}
   */
  async removeParticipant(sock, groupJid, targetJids) {
    try {
      if (!sock || typeof sock.groupParticipantsUpdate !== 'function') {
        return { success: false, error: 'Socket groupParticipantsUpdate unavailable' };
      }

      const list = Array.isArray(targetJids) ? targetJids : [targetJids];
      const candidateJids = [...new Set(list.filter(Boolean))];
      const triedJids = new Set();

      for (const rawJid of candidateJids) {
        const jid = rawJid.includes(':')
          ? rawJid.split(':')[0] + '@' + rawJid.split('@')[1]
          : rawJid;

        if (triedJids.has(jid)) continue;
        triedJids.add(jid);

        try {
          logger.info(`[SecurityService] Calling sock.groupParticipantsUpdate to remove ${jid} in ${groupJid}`);
          const res = await sock.groupParticipantsUpdate(groupJid, [jid], 'remove');
          logger.info(`[SecurityService] groupParticipantsUpdate response for ${jid}: ${JSON.stringify(res)}`);

          if (Array.isArray(res) && res.length > 0) {
            const first = res[0];
            const status = String(first?.status || '');
            if (status === '200' || status === '204' || !first?.status) {
              logger.info(`[SecurityService] Successfully removed participant ${jid} from ${groupJid}`);
              return { success: true, removedJid: jid };
            }
            logger.warn(`[SecurityService] Participant remove status ${status} for ${jid}`);
          } else {
            return { success: true, removedJid: jid };
          }
        } catch (attemptErr) {
          logger.warn(`[SecurityService] Attempt failed removing ${jid}: ${attemptErr.message}`);
        }
      }

      return { success: false, error: 'WhatsApp rejected participant removal for all candidate JIDs' };
    } catch (err) {
      logger.warn(`[SecurityService] Failed to remove participant: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  /**
   * Main entry point to process an incoming group message for security violations
   * Called in messageHandler.js in a single pass before command execution
   * @param {object} params - { sock, rawMessage, messageInfo }
   * @returns {Promise<{ handled: boolean, violation?: object }>}
   */
  async processIncomingMessage({ sock, rawMessage, messageInfo }) {
    try {
      if (!rawMessage || !rawMessage.key) return { handled: false };

      const { from, sender, senderNumber, isGroup, isSenderOwner, isSenderAdmin, isBotAdminUser } = messageInfo;

      // Group security rules only apply to group conversations
      if (!isGroup) return { handled: false };

      // Deduplicate messages
      const messageId = rawMessage.key.id;
      if (messageId) {
        if (this.processedMessageIds.has(messageId)) return { handled: false };
        this.processedMessageIds.add(messageId);
        if (this.processedMessageIds.size > this.maxCacheSize) {
          const iter = this.processedMessageIds.values();
          for (let i = 0; i < 500; i++) {
            const val = iter.next().value;
            if (val) this.processedMessageIds.delete(val);
          }
        }
      }

      // Exemptions:
      // 1. Bot account messages (rawMessage.key.fromMe)
      if (rawMessage.key.fromMe) return { handled: false };

      // 2. Bot Owner
      if (isSenderOwner) return { handled: false };

      // 3. Group Administrators
      if (isSenderAdmin) return { handled: false };

      // Retrieve persistent group settings
      const group = db.getGroup(from);
      if (!group) return { handled: false };

      const text = messageInfo.body || '';

      // --- 1. ANTI BADWORD DETECTION ---
      if (group.antibadword && text) {
        const badwordCheck = this.checkBadword(text, group.filterWords || []);
        if (badwordCheck.detected) {
          logger.info(`[SecurityService] Badword detected from ${senderNumber} in ${from}: "${badwordCheck.matchedWord}"`);
          await this.handleViolation({
            sock,
            rawMessage,
            groupJid: from,
            senderJid: sender,
            senderNumber,
            category: 'badword',
            violationName: 'Inappropriate Language',
            reason: `Detected prohibited word/phrase: "${badwordCheck.matchedWord}"`,
            isBotAdminUser,
            groupMetadata: messageInfo.groupMetadata
          });
          return { handled: true, violation: { type: 'badword', word: badwordCheck.matchedWord } };
        }
      }

      // --- 2. ANTI LINK DETECTION ---
      if (group.antilink && text) {
        const linkCheck = this.checkLink(text, group.trustedDomains || []);
        if (linkCheck.detected) {
          logger.info(`[SecurityService] Prohibited link detected from ${senderNumber} in ${from}: "${linkCheck.link}"`);
          await this.handleViolation({
            sock,
            rawMessage,
            groupJid: from,
            senderJid: sender,
            senderNumber,
            category: 'antilink',
            violationName: 'Prohibited Link',
            reason: `Unauthorized link shared: "${linkCheck.link}"`,
            isBotAdminUser,
            groupMetadata: messageInfo.groupMetadata
          });
          return { handled: true, violation: { type: 'antilink', link: linkCheck.link } };
        }
      }

      // --- 3. ANTI SPAM & ANTI FLOOD DETECTION ---
      if (group.antispam || group.antiflood) {
        const spamCheck = this.checkSpam(from, senderNumber, messageId, text, rawMessage.key);
        if (spamCheck.detected) {
          // If member is in burst cooldown, silently delete the message to protect the chat without spamming warnings
          if (spamCheck.isBurstCooldown) {
            if (isBotAdminUser) {
              await this.deleteMessage(sock, from, rawMessage.key);
            }
            return { handled: true, violation: { type: 'spam_burst_suppressed' } };
          }

          logger.info(`[SecurityService] Spam/Flood incident detected from ${senderNumber} in ${from} (type: ${spamCheck.type})`);
          // Delete all detected offending keys from the spam incident
          if (isBotAdminUser && Array.isArray(spamCheck.offendingKeys)) {
            for (const key of spamCheck.offendingKeys) {
              await this.deleteMessage(sock, from, key);
            }
          }

          await this.handleViolation({
            sock,
            rawMessage,
            groupJid: from,
            senderJid: sender,
            senderNumber,
            category: group.antiflood && !group.antispam ? 'antiflood' : 'antispam',
            violationName: group.antiflood && !group.antispam ? 'Message Flooding' : 'Message Flooding & Spam',
            reason: `Excessive flooding/spam detected (${spamCheck.type})`,
            isBotAdminUser,
            groupMetadata: messageInfo.groupMetadata,
            alreadyDeleted: isBotAdminUser
          });
          return { handled: true, violation: { type: group.antiflood && !group.antispam ? 'antiflood' : 'antispam', subtype: spamCheck.type } };
        }
      }

      // --- 4. ANTI BOT DETECTION ---
      if (group.antibot && messageId) {
        const isForeignBotMsg = /^(BAE5|3EB0|4EB0)[A-F0-9]{8,}$/i.test(messageId);
        if (isForeignBotMsg && !rawMessage.key?.fromMe) {
          logger.info(`[SecurityService] Foreign bot message detected from ${senderNumber} in ${from} (id: ${messageId})`);
          if (isBotAdminUser) {
            await this.deleteMessage(sock, from, rawMessage.key);
            const freshParticipants = messageInfo.groupMetadata?.participants || [];
            const candidateJids = this.findParticipantJids(freshParticipants, sender, senderNumber);
            await this.removeParticipant(sock, from, candidateJids);
          }
          await sock.sendMessage(from, {
            text: formatCard('🤖 ANTI-BOT SHIELD', [
              `👤 *Detected Bot:* @${senderNumber}`,
              `🛡️ *Action:* ${isBotAdminUser ? 'Message deleted & bot removed ✅' : 'Bot detected (Promote KHAN MD to Admin to auto-kick)'}`
            ]),
            mentions: [sender]
          });
          return { handled: true, violation: { type: 'antibot', messageId } };
        }
      }

      return { handled: false };
    } catch (err) {
      logger.error(`Error in SecurityService processIncomingMessage: ${err.message}`, err);
      return { handled: false };
    }
  }

  /**
   * Handles enforcement actions for any detected security violation
   * @param {object} params
   */
  async handleViolation({
    sock,
    rawMessage,
    groupJid,
    senderJid,
    senderNumber,
    category,
    violationName,
    reason,
    isBotAdminUser,
    groupMetadata = null,
    alreadyDeleted = false
  }) {
    // 1. Attempt message deletion if not already deleted
    let deleted = alreadyDeleted;
    if (!alreadyDeleted && isBotAdminUser) {
      deleted = await this.deleteMessage(sock, groupJid, rawMessage.key);
    }

    // 2. Record violation in shared warning system
    const warningRecord = this.addWarning(groupJid, senderNumber, {
      category,
      messageId: rawMessage.key?.id,
      reason
    });

    const strikeCount = warningRecord.count;

    // 3. Check if member exceeded 3 strikes (4th violation triggers removal)
    if (strikeCount >= 4) {
      // 4th VIOLATION: REMOVAL
      let liveIsBotAdmin = isBotAdminUser;
      let freshParticipants = (groupMetadata && groupMetadata.participants) || [];

      // Re-verify bot admin status with fresh live group metadata to avoid stale cache or LID mismatches
      try {
        if (typeof sock.groupMetadata === 'function') {
          const freshMeta = await sock.groupMetadata(groupJid);
          if (freshMeta && Array.isArray(freshMeta.participants)) {
            freshParticipants = freshMeta.participants;
            const botJid = sock.user?.id || '';
            liveIsBotAdmin = permissions.isBotAdmin(freshParticipants, botJid, sock);
          }
        }
      } catch (metaErr) {
        logger.debug(`[SecurityService] Metadata refresh error: ${metaErr.message}`);
      }

      if (liveIsBotAdmin) {
        const candidateJids = this.findParticipantJids(freshParticipants, senderJid, senderNumber);
        const removeResult = await this.removeParticipant(sock, groupJid, candidateJids);
        if (removeResult.success) {
          // Clear warning count after removal
          this.resetWarnings(groupJid, senderNumber);

          const lines = [
            `🚨 *GROUP SECURITY ENFORCEMENT*`,
            '',
            `👤 *Member:* @${senderNumber}`,
            `🚫 *Violation:* ${violationName}`,
            `⚠️ *Strikes:* 4/3 (Limit Exceeded)`,
            `❌ *Action:* Removed from group`,
            '',
            `⚖️ *Disciplinary removal executed.*`
          ];

          await sock.sendMessage(groupJid, {
            text: formatCard('🚨 KHAN MD SECURITY', lines),
            mentions: [senderJid]
          });
        } else {
          // Removal failed
          const lines = [
            `⚠️ *GROUP SECURITY ENFORCEMENT*`,
            '',
            `👤 *Member:* @${senderNumber}`,
            `🚫 *Violation:* ${violationName}`,
            `⚠️ *Strikes:* 4/3 (Limit Exceeded)`,
            `❌ *Action:* Removal failed (${removeResult.error || 'Permission error'})`,
            '',
            `📢 *Group Admins:* Please remove this member manually.`
          ];

          await sock.sendMessage(groupJid, {
            text: formatCard('⚠️ KHAN MD SECURITY', lines),
            mentions: [senderJid]
          });
        }
      } else {
        // Bot is not admin
        const lines = [
          `⚠️ *GROUP SECURITY ALERT*`,
          '',
          `👤 *Member:* @${senderNumber}`,
          `🚫 *Violation:* ${violationName}`,
          `⚠️ *Strikes:* 4/3 (Limit Exceeded)`,
          `⚠️ *Action:* Member reached 4/3 strikes and must be removed!`,
          `📢 *Notice:* KHAN MD is not a Group Admin to remove members automatically.`,
          '',
          `👑 *Admins:* Please promote KHAN MD to Admin for automated enforcement.`
        ];

        await sock.sendMessage(groupJid, {
          text: formatCard('⚠️ KHAN MD SECURITY', lines),
          mentions: [senderJid]
        });
      }
    } else {
      // 1st, 2nd, or 3rd VIOLATION: ISSUE WARNING
      const actionText = deleted
        ? 'Message deleted for everyone ✅'
        : isBotAdminUser
          ? 'Warning issued'
          : 'Warning recorded (Bot needs Admin to delete messages)';

      const lines = [
        `⚠️ *GROUP SECURITY ALERT*`,
        '',
        `👤 *Member:* @${senderNumber}`,
        `🚫 *Violation:* ${violationName} detected`,
        `⚠️ *Warning:* ${strikeCount}/3`,
        `🛡️ *Action:* ${actionText}`,
        '',
        `📌 *Please follow group rules!*`,
        `_(4th violation will result in immediate removal)_`
      ];

      await sock.sendMessage(groupJid, {
        text: formatCard('⚠️ KHAN MD SECURITY', lines),
        mentions: [senderJid]
      });
    }
  }
}

const securityService = new SecurityService();
module.exports = securityService;
