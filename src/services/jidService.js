/**
 * KHAN MD - WhatsApp Channel JID Extractor Service
 * Developer: MOAZZAM
 * 
 * Safely parses WhatsApp Channel links, manages interactive 2-step pending requests,
 * and fetches official channel metadata using Baileys newsletterMetadata API.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const logger = require('../helpers/logger');

const { S_WHATSAPP_NET } = require('@whiskeysockets/baileys');

// Baileys internals: WhatsApp sometimes answers w:mex newsletter queries with
// a binary node payload instead of JSON, which crashes its JSON.parse.
let decodeBinaryNode = null;
try {
  ({ decodeBinaryNode } = require('@whiskeysockets/baileys/lib/WABinary/decode.js'));
} catch (e) {
  decodeBinaryNode = null;
}

const METADATA_QUERY_ID = '6563316087068696';
const DIAG_FILE = path.join(process.cwd(), 'temp', 'jid-diag.log');

class JidService {
  constructor() {
    // Map of pending requests: `${chatJid}:${senderNumber}` -> { timer, timestamp }
    this.pendingRequests = new Map();
    // Default interactive TTL: 2 minutes (120,000 ms)
    this.PENDING_TTL_MS = 2 * 60 * 1000;
  }

  /**
   * Generates a storage key for chat and sender isolation
   */
  getPendingKey(chatJid, senderNumber) {
    return `${chatJid}:${senderNumber}`;
  }

  /**
   * Parses text to detect WhatsApp Channel or Group invite links
   * @param {string} text 
   * @returns {{ isChannel: boolean, isGroup: boolean, inviteCode: string|null, isInvalid: boolean }}
   */
  parseChannelLink(text) {
    if (!text || typeof text !== 'string') {
      return { isChannel: false, isGroup: false, inviteCode: null, isInvalid: true };
    }

    const cleanText = text.trim();

    // Check for WhatsApp Group invite link first
    const groupMatch = cleanText.match(/(?:https?:\/\/)?(?:chat\.whatsapp\.com\/)([a-zA-Z0-9_-]+)/i);
    if (groupMatch) {
      return { isChannel: false, isGroup: true, inviteCode: groupMatch[1], isInvalid: false };
    }

    // Check for WhatsApp Channel invite link
    const channelMatch = cleanText.match(/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/([a-zA-Z0-9_-]+)/i);
    if (channelMatch) {
      return { isChannel: true, isGroup: false, inviteCode: channelMatch[1], isInvalid: false };
    }

    return { isChannel: false, isGroup: false, inviteCode: null, isInvalid: true };
  }

  /**
   * Sets a pending interactive link request for a user
   */
  setPending(chatJid, senderNumber) {
    const key = this.getPendingKey(chatJid, senderNumber);

    // Clear any existing timer
    if (this.pendingRequests.has(key)) {
      const existing = this.pendingRequests.get(key);
      if (existing && existing.timer) {
        clearTimeout(existing.timer);
      }
    }

    const timer = setTimeout(() => {
      this.clearPending(chatJid, senderNumber);
      logger.debug(`[JidService] Pending request expired for ${key}`);
    }, this.PENDING_TTL_MS);

    this.pendingRequests.set(key, {
      timestamp: Date.now(),
      timer
    });

    logger.info(`[JidService] Registered pending request for ${key} (TTL: 2m)`);
  }

  /**
   * Checks if user has a pending request
   */
  hasPending(chatJid, senderNumber) {
    const key = this.getPendingKey(chatJid, senderNumber);
    return this.pendingRequests.has(key);
  }

  /**
   * Clears pending request
   */
  clearPending(chatJid, senderNumber) {
    const key = this.getPendingKey(chatJid, senderNumber);
    if (this.pendingRequests.has(key)) {
      const item = this.pendingRequests.get(key);
      if (item && item.timer) {
        clearTimeout(item.timer);
      }
      this.pendingRequests.delete(key);
    }
  }

  /**
   * Clears all pending requests (useful during tests or shutdown)
   */
  clearAllPending() {
    for (const [key, item] of this.pendingRequests.entries()) {
      if (item && item.timer) {
        clearTimeout(item.timer);
      }
    }
    this.pendingRequests.clear();
  }

  /**
   * Formats the official KHAN MD Channel Info response card
   * @param {string} channelName 
   * @param {string} channelJid 
   * @returns {string}
   */
  formatResponseCard(channelName, channelJid) {
    return (
`╭━━〔 KHAN MD 〕━━╮
┃ 📢 CHANNEL INFO
┃
┃ 📛 Name: ${channelName}
┃
┃ 🆔 CHANNEL JID:
┃ ${channelJid}
┃
╰━━━━━━━━━━━━━━━━╯

⚡ POWERED BY MOAZZAM`
    );
  }

  diag(message) {
    try {
      fs.appendFileSync(DIAG_FILE, `[${new Date().toISOString()}] ${message}\n`);
    } catch (e) {}
  }

  toChannelJid(rawId) {
    const id = String(rawId || '').trim();
    if (!id) return '';
    return id.includes('@newsletter') ? id : `${id}@newsletter`;
  }

  /**
   * Normalizes metadata returned by Baileys newsletterMetadata
   */
  normalizeMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object') return null;
    const rawId = metadata.id || metadata.result?.id;
    if (!rawId) return null;
    const name =
      metadata.name ||
      metadata.result?.name ||
      metadata.thread_metadata?.name?.text ||
      metadata.result?.thread_metadata?.name?.text ||
      metadata.subject ||
      'WhatsApp Channel';
    return { id: this.toChannelJid(rawId), name, raw: metadata };
  }

  /**
   * Finds a direct child node by tag inside a Baileys binary node
   */
  findChildNode(node, tag) {
    const children = Array.isArray(node?.content) ? node.content : [];
    return children.find((c) => c && c.tag === tag) || null;
  }

  parseJsonTextBuffer(buf) {
    const text = buf.toString('utf8').replace(/^\uFEFF/, '');
    const candidates = [text, text.replace(/^[\u0000-\u0008\u000B\u000C\u000E-\u001F]+/, '')];
    const braces = [text.indexOf('{'), text.indexOf('[')].filter((i) => i >= 0);
    if (braces.length) candidates.push(text.slice(Math.min(...braces)));
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (e) {}
    }
    return null;
  }

  extractFromPayload(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const node = payload.result && typeof payload.result === 'object' ? payload.result : payload;
    const rawId = node.id || node.newsletter_id || node.jid;
    if (!rawId) return null;
    const name =
      node.name ||
      node.thread_metadata?.name?.text ||
      node.thread_metadata?.name ||
      node.title ||
      'WhatsApp Channel';
    return { id: this.toChannelJid(rawId), name, tree: payload };
  }

  /**
   * Recursively extracts channel JID/name from a decoded binary node tree
   */
  extractFromBinaryNode(root) {
    const jidRe = /^\d{10,}@newsletter$/;
    let id = null;
    let name = null;

    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      const tag = String(node.tag || '');
      const attrs = node.attrs || {};

      for (const [key, value] of Object.entries(attrs)) {
        if (typeof value !== 'string' || !value) continue;
        if (jidRe.test(value) && !id) id = value;
        else if (/^\d{10,}$/.test(value) && !id) id = `${value}@newsletter`;
        else if (!name && /name|title|subject/i.test(key)) name = value.trim();
      }

      if (Buffer.isBuffer(node.content)) {
        const text = node.content.toString('utf8').trim();
        if (jidRe.test(text) && !id) id = text;
        else if (/^\d{10,}$/.test(text) && !id) id = `${text}@newsletter`;
        else if (!name && text && /name|title|subject|header/i.test(tag)) name = text;
      } else if (Array.isArray(node.content)) {
        for (const child of node.content) visit(child);
      }
    };

    visit(root);
    if (!id) return null;
    return { id: this.toChannelJid(id), name: name || 'WhatsApp Channel', tree: root };
  }

  /**
   * Decodes raw w:mex response content (JSON, compressed JSON or binary node)
   */
  async decodeMexContent(content) {
    if (Array.isArray(content)) {
      const extracted = this.extractFromBinaryNode({ tag: 'result', attrs: {}, content });
      if (extracted) return extracted;
    }

    let buf;
    try {
      buf = Buffer.isBuffer(content) ? content : Buffer.from(content || '');
    } catch (e) {
      this.diag(`content-conversion-failed: ${e.message}`);
      return null;
    }
    this.diag(`content len=${buf.length} head=${buf.subarray(0, 32).toString('hex')}`);

    let parsed = this.parseJsonTextBuffer(buf);
    if (parsed) {
      if (Array.isArray(parsed.errors) && parsed.errors.length) {
        this.diag(`graphql-errors: ${JSON.stringify(parsed.errors).slice(0, 1000)}`);
        return null;
      }
      const data = parsed.data || parsed;
      const payload = data.xwa2_newsletter || data.xwa2_newsletter_metadata || data;
      const extracted = this.extractFromPayload(payload);
      if (extracted) return extracted;
    }

    for (const method of ['inflateSync', 'gunzipSync', 'inflateRawSync', 'brotliDecompressSync']) {
      if (typeof zlib[method] !== 'function') continue;
      try {
        const inflated = zlib[method](buf);
        parsed = this.parseJsonTextBuffer(inflated);
        if (parsed) {
          const data = parsed.data || parsed;
          const payload = data.xwa2_newsletter || data.xwa2_newsletter_metadata || data;
          const extracted = this.extractFromPayload(payload);
          if (extracted) return extracted;
        }
      } catch (e) {}
    }

    if (typeof decodeBinaryNode === 'function') {
      try {
        const tree = await decodeBinaryNode(buf);
        this.diag(`binary-node: ${JSON.stringify(tree).slice(0, 2500)}`);
        const extracted = this.extractFromBinaryNode(tree);
        if (extracted) return extracted;
      } catch (e) {
        this.diag(`binary-decode-failed: ${e.message}`);
      }
    }

    const text = buf.toString('utf8');
    const match = text.match(/(\d{10,})@newsletter/) || text.match(/12036\d{8,}/);
    if (match) {
      return { id: this.toChannelJid(match[1] || match[0]), name: 'WhatsApp Channel', tree: null };
    }

    return null;
  }

  /**
   * Fallback: performs the w:mex newsletter metadata query manually so the
   * response can be decoded safely instead of crashing inside Baileys.
   */
  async fetchMetadataRaw(sock, inviteCode) {
    if (typeof sock.query !== 'function') return null;

    const variables = {
      fetch_creation_time: true,
      fetch_full_image: true,
      fetch_viewer_metadata: true,
      input: { key: inviteCode, type: 'INVITE' }
    };

    const iq = {
      tag: 'iq',
      attrs: {
        id: typeof sock.generateMessageTag === 'function'
          ? sock.generateMessageTag()
          : `3EB0${Date.now().toString(16)}`,
        type: 'get',
        to: S_WHATSAPP_NET,
        xmlns: 'w:mex'
      },
      content: [{
        tag: 'query',
        attrs: { query_id: METADATA_QUERY_ID },
        content: Buffer.from(JSON.stringify({ variables }), 'utf-8')
      }]
    };

    try {
      const result = await sock.query(iq);
      const child = this.findChildNode(result, 'result');
      if (!child || !child.content) {
        this.diag(`raw-query-empty-result: ${JSON.stringify({ tag: result?.tag, attrs: result?.attrs }).slice(0, 500)}`);
        return null;
      }
      return await this.decodeMexContent(child.content);
    } catch (err) {
      this.diag(`raw-query-error: ${err.message}`);
      logger.warn(`[JidService] Raw w:mex query failed: ${err.message}`);
      return null;
    }
  }

  /**
   * Calls Baileys newsletterMetadata to retrieve real channel details,
   * with a manual w:mex fallback for binary responses.
   * @param {object} sock Baileys socket instance
   * @param {string} inviteCode Channel invitation code
   */
  async fetchMetadata(sock, inviteCode) {
    if (!sock) {
      throw new Error('WhatsApp connection is not ready. Please try again in a few moments.');
    }

    if (typeof sock.newsletterMetadata !== 'function') {
      throw new Error('The installed WhatsApp socket does not support channel newsletter queries.');
    }

    logger.info(`[JidService] Querying Baileys newsletterMetadata for code: ${inviteCode}`);

    try {
      const metadata = await sock.newsletterMetadata('invite', inviteCode);
      const normalized = this.normalizeMetadata(metadata);
      if (normalized) return normalized;
      logger.warn('[JidService] newsletterMetadata returned an unrecognized payload; trying raw w:mex fallback.');
    } catch (err) {
      logger.warn(`[JidService] newsletterMetadata failed (${err.message}); trying raw w:mex fallback.`);
      this.diag(`newsletterMetadata-error: ${err.message}`);
    }

    const fallback = await this.fetchMetadataRaw(sock, inviteCode);
    if (fallback && fallback.id) {
      logger.info(`[JidService] Resolved channel via raw w:mex fallback: ${fallback.id}`);
      return { id: fallback.id, name: fallback.name || 'WhatsApp Channel', raw: fallback.tree || fallback };
    }

    throw new Error('Channel not found or unavailable. Please verify the invitation link.');
  }

  /**
   * Processes a channel link and sends the formatted reply
   */
  async extractChannelJid({ sock, input, reply }) {
    const parseResult = this.parseChannelLink(input);

    if (parseResult.isGroup) {
      await reply(
        '❌ This is a WhatsApp Group invitation link, not a Channel link.\n\n' +
        'Please send a WhatsApp Channel link (e.g., https://whatsapp.com/channel/...)'
      );
      return false;
    }

    if (parseResult.isInvalid || !parseResult.inviteCode) {
      await reply(
        '❌ Invalid WhatsApp Channel link.\n\n' +
        'Please provide a valid channel link in this format:\n' +
        'https://whatsapp.com/channel/CHANNEL_CODE'
      );
      return false;
    }

    try {
      const data = await this.fetchMetadata(sock, parseResult.inviteCode);
      const card = this.formatResponseCard(data.name, data.id);
      await reply(card);
      return true;
    } catch (err) {
      logger.warn(`[JidService] Resolution failed: ${err.message}`);
      await reply(
        `❌ Could not resolve WhatsApp Channel.\n\n` +
        `Reason: ${err.message || 'Invalid or expired channel invite code.'}`
      );
      return false;
    }
  }

  /**
   * Intercepts messages in messageHandler if user has an active pending .jid prompt
   */
  async handlePendingMessage({ sock, rawMessage, messageInfo }) {
    const { from, senderNumber, body } = messageInfo;
    if (!from || !senderNumber || !body) return false;

    if (!this.hasPending(from, senderNumber)) {
      return false;
    }

    // User provided message responding to .jid prompt - clear pending session immediately
    this.clearPending(from, senderNumber);
    logger.info(`[JidService] Processing pending channel link response from ${senderNumber}`);

    // Create reply helper
    const reply = async (content) => {
      const payload = typeof content === 'string' ? { text: content } : content;
      try {
        return await sock.sendMessage(from, payload, { quoted: rawMessage });
      } catch (quoteErr) {
        return await sock.sendMessage(from, payload);
      }
    };

    await this.extractChannelJid({ sock, input: body, reply });
    return true;
  }
}

module.exports = new JidService();
