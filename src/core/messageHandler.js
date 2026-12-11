const permissions = require('./permissions');
const commandHandler = require('./commandHandler');
const config = require('../config/config');
const logger = require('../helpers/logger');
const autoReactService = require('../services/autoReactService');
const autoTypingService = require('../services/autoTypingService');
const autoRecordingService = require('../services/autoRecordingService');
const securityService = require('../services/securityService');
const jidService = require('../services/jidService');
const pairFlow = require('../services/pairFlow');

// Simple bounded cache for group metadata to avoid spamming WhatsApp servers
const groupMetadataCache = new Map();
const CACHE_TTL_MS = 60 * 1000; // 1 minute
const MAX_GROUP_CACHE_SIZE = 2000;

/**
 * Unwraps nested message structures (ephemeral, viewOnce, etc.)
 */
const unwrapMessage = (msg) => {
  if (!msg) return {};
  if (msg.ephemeralMessage?.message) return unwrapMessage(msg.ephemeralMessage.message);
  if (msg.viewOnceMessage?.message) return unwrapMessage(msg.viewOnceMessage.message);
  if (msg.viewOnceMessageV2?.message) return unwrapMessage(msg.viewOnceMessageV2.message);
  if (msg.documentWithCaptionMessage?.message) return unwrapMessage(msg.documentWithCaptionMessage.message);
  return msg;
};

/**
 * Extracts plain text body from different Baileys message shapes
 */
const extractMessageBody = (raw) => {
  if (!raw || !raw.message) return '';

  const m = unwrapMessage(raw.message);

  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
  if (m.imageMessage?.caption) return m.imageMessage.caption;
  if (m.videoMessage?.caption) return m.videoMessage.caption;
  if (m.documentMessage?.caption) return m.documentMessage.caption;
  if (m.buttonsResponseMessage?.selectedButtonId) return m.buttonsResponseMessage.selectedButtonId;
  if (m.listResponseMessage?.singleSelectReply?.selectedRowId) return m.listResponseMessage.singleSelectReply.selectedRowId;
  if (m.templateButtonReplyMessage?.selectedId) return m.templateButtonReplyMessage.selectedId;

  return '';
};

/**
 * Fetches group metadata with memory cache
 */
const getCachedGroupMetadata = async (sock, groupJid, forceRefresh = false) => {
  const cached = groupMetadataCache.get(groupJid);
  const now = Date.now();

  if (!forceRefresh && cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const data = await sock.groupMetadata(groupJid);
    if (groupMetadataCache.size >= MAX_GROUP_CACHE_SIZE) {
      const oldestKey = groupMetadataCache.keys().next().value;
      if (oldestKey) groupMetadataCache.delete(oldestKey);
    }
    groupMetadataCache.set(groupJid, { data, timestamp: now });
    return data;
  } catch (err) {
    logger.debug(`Could not fetch metadata for group ${groupJid}: ${err.message}`);
    return null;
  }
};

const clearGroupMetadataCache = (groupJid = null) => {
  if (groupJid) {
    groupMetadataCache.delete(groupJid);
  } else {
    groupMetadataCache.clear();
  }
};

/**
 * Main message handler processing Baileys upsert event
 * @param {object} options.scoped - true for per-user (secondary) sockets: skips
 *   the primary account's global automation so user sessions stay isolated.
 */
const handleUpsertMessage = async (sock, rawMessage, options = {}) => {
  const scoped = options.scoped === true;
  const sessionId = options.sessionId || null;
  const authDir = options.authDir || null;
  try {
    if (!rawMessage || !rawMessage.message) return;

    const key = rawMessage.key;
    const from = key.remoteJid;

    // Ignore status broadcasts
    if (!from || from === 'status@broadcast') return;

    // Avoid executing bot-generated automated replies as new commands
    if (key.id && autoReactService.botSentMessageIds.has(key.id)) return;

    const isGroup = permissions.isGroup(from);
    const botJid = sock.user?.id || '';

    // Sender detection
    let sender = isGroup ? (key.participant || rawMessage.participant) : from;

    // If message is sent by bot account itself (e.g., self-chat or testing from host phone)
    if (key.fromMe) {
      sender = botJid || from;
    }

    if (!sender) return;

    const senderNumber = permissions.getCleanNumber(sender);
    const isSenderOwner = scoped
      ? (Boolean(key.fromMe) || (botJid ? permissions.getCleanNumber(sender) === permissions.getCleanNumber(botJid) : false))
      : (key.fromMe || permissions.isOwner(sender, config, botJid));

    // Primary-account automation only; per-user sessions must not inherit the
    // owner's global auto-react / presence loops.
    if (!scoped) {
      // Global Auto React Processing (Handles text, images, videos, voice notes, stickers, docs)
      autoReactService.processIncomingMessage(sock, rawMessage);

      // Remember the chat so the continuous presence loops can target it
      autoTypingService.noteChatActivity(sock, from);
      autoRecordingService.noteChatActivity(sock, from);
    }

    const body = extractMessageBody(rawMessage);

    let groupMetadata = null;
    let isSenderAdmin = false;
    let isBotAdminUser = false;

    if (isGroup) {
      groupMetadata = await getCachedGroupMetadata(sock, from);
      if (groupMetadata && Array.isArray(groupMetadata.participants)) {
        isSenderAdmin = permissions.isGroupAdmin(groupMetadata.participants, sender, authDir);
        isBotAdminUser = permissions.isBotAdmin(groupMetadata.participants, botJid, sock, authDir);
      }
    }

    const messageInfo = {
      from,
      sender,
      senderNumber,
      body,
      isGroup,
      groupMetadata,
      isSenderOwner,
      isSenderAdmin,
      isBotAdminUser,
      scoped,
      sessionId
    };

    // Central Group Security & Protection Engine (Anti Badword, Anti Spam, Anti Link)
    // Scoped user sessions use their own configuration policy; skip the owner's global engine.
    if (isGroup && !scoped) {
      const securityResult = await securityService.processIncomingMessage({ sock, rawMessage, messageInfo });
      if (securityResult && securityResult.handled) {
        return;
      }
    }

    if (!body) return;

    const trimmedBody = body.trim();
    const prefix = config.prefix;

    // Check if message is a command
    if (trimmedBody.startsWith(prefix)) {
      // Clear pending interactive prompts so the new command executes cleanly
      jidService.clearPending(from, senderNumber);
      pairFlow.clearPending(from, senderNumber);
      logger.info(`Incoming command message detected: "${trimmedBody}" from ${senderNumber}`);
      await commandHandler.handle({ sock, rawMessage, messageInfo });
      return;
    }

    // Pending .pair number entry (only the requesting chat/sender)
    const pairHandled = await pairFlow.handlePendingMessage({ sock, rawMessage, messageInfo });
    if (pairHandled) {
      return;
    }

    // Check if this sender has a pending interactive session (such as JID extraction)
    const jidHandled = await jidService.handlePendingMessage({ sock, rawMessage, messageInfo });
    if (jidHandled) {
      return;
    }

    // Route to command handler
    await commandHandler.handle({ sock, rawMessage, messageInfo });
  } catch (err) {
    logger.error(`Error in messageHandler: ${err.message}`, err);
  }
};

module.exports = {
  unwrapMessage,
  extractMessageBody,
  handleUpsertMessage,
  getCachedGroupMetadata,
  clearGroupMetadataCache
};
