const db = require('../database/db');
const config = require('../config/config');
const logger = require('../helpers/logger');
const permissions = require('../core/permissions');

class ModeService {
  constructor() {
    this.validModes = ['public', 'private'];
  }

  /**
   * Returns current mode ('public' or 'private')
   * Persists in database, fallback to config.mode or 'public'
   * @returns {string}
   */
  getMode(sessionId = null) {
    try {
      if (sessionId) {
        const sSettings = db.getSessionSettings(sessionId);
        const sMode = (sSettings?.mode || '').toLowerCase().trim();
        if (this.validModes.includes(sMode)) return sMode;
        return 'public';
      }
      const settings = db.getSettings();
      const stored = (settings?.mode || '').toLowerCase().trim();
      if (this.validModes.includes(stored)) {
        return stored;
      }
    } catch (e) {}

    const cfgMode = (config.mode || '').toLowerCase().trim();
    if (this.validModes.includes(cfgMode)) {
      return cfgMode;
    }

    return 'public';
  }

  /**
   * Sets current mode and persists to database and config
   * @param {string} mode - 'public' or 'private'
   * @param {string|null} sessionId - optional per-user session ID
   * @returns {string}
   */
  setMode(mode, sessionId = null) {
    const normalized = (mode || '').toLowerCase().trim();
    if (!this.validModes.includes(normalized)) {
      throw new Error(`Invalid mode: "${mode}". Valid modes are: public, private`);
    }

    if (sessionId) {
      db.updateSessionSettings(sessionId, (s) => {
        s.mode = normalized;
      });
      db.saveNow();
      logger.info(`[ModeService] Session ${sessionId.slice(0, 8)} mode switched to: ${normalized.toUpperCase()}`);
      return normalized;
    }

    db.updateSettings((s) => {
      s.mode = normalized;
    });
    db.saveNow();

    config.mode = normalized;
    logger.info(`[ModeService] Global access mode switched to: ${normalized.toUpperCase()}`);
    return normalized;
  }

  /**
   * Checks if current mode is public
   * @returns {boolean}
   */
  isPublic() {
    return this.getMode() === 'public';
  }

  /**
   * Checks if current mode is private
   * @returns {boolean}
   */
  isPrivate() {
    return this.getMode() === 'private';
  }

  /**
   * Validates whether a message originated from the authentic paired WhatsApp account
   * Based on authentic Baileys session, key.fromMe, and matching bot account JID
   * @param {object} param0
   * @returns {boolean}
   */
  isPairedAccount({ rawMessage, sock, senderJid, isExplicitPaired }) {
    if (isExplicitPaired === true) return true;

    // Check 1: Message key origin - fromMe indicates sent by the device running the bot
    if (rawMessage?.key?.fromMe) {
      // Exclude automated messages sent by the bot's own code
      try {
        const autoReactService = require('./autoReactService');
        if (rawMessage.key.id && autoReactService.botSentMessageIds.has(rawMessage.key.id)) {
          return false;
        }
      } catch (e) {}
      return true;
    }

    // Check 2: Matching connected bot account JID / phone digits
    const botJid = sock?.user?.id || '';
    if (botJid && senderJid) {
      const cleanBot = permissions.getCleanNumber(botJid);
      const cleanSender = permissions.getCleanNumber(senderJid);
      if (cleanBot && cleanSender && cleanBot === cleanSender) {
        return true;
      }
    }

    return false;
  }

  /**
   * Central Access Control Middleware
   * Validates whether a command execution is allowed under the current mode
   * @param {object} param0
   * @returns {{allowed: boolean, reason?: string, silent?: boolean, message?: string}}
   */
  validateAccess({
    commandName,
    plugin,
    rawMessage,
    sock,
    senderJid,
    isSenderAdmin = false,
    isBotAdminUser = false,
    isGroupChat = false,
    isExplicitPaired = false,
    scoped = false,
    sessionId = null
  }) {
    const isPaired = this.isPairedAccount({ rawMessage, sock, senderJid, isExplicitPaired });
    const currentMode = this.getMode(sessionId);

    // 1. Mode control commands: .public, .private
    if (commandName === 'public' || commandName === 'private') {
      if (!isPaired) {
        // Section 3: Only the actual paired WhatsApp account may execute .public, .private
        // Section 7: Do not send confirmation if the requester is unauthorized.
        return {
          allowed: false,
          reason: 'unauthorized_mode_control',
          silent: true
        };
      }
      return { allowed: true, isPaired: true };
    }

    // 2. Self-service session commands stay reachable in every mode:
    //    .pair only creates a session for the requester (rate-limited) and
    //    .dispair can only remove the requester's own session (enforced in
    //    userSessionManager). Otherwise private mode would make linking impossible.
    //    Match the resolved plugin name too, so aliases (.paircode, .unpair) work.
    const isSessionCommand = plugin?.name === 'pair' || plugin?.name === 'dispair';
    if (isSessionCommand || commandName === 'pair' || commandName === 'dispair') {
      if (isGroupChat) {
        return {
          allowed: false,
          reason: 'private_only',
          message: 'This command can only be used in private chat.'
        };
      }
      return { allowed: true, isPaired };
    }

    // 3. Private Mode: Only paired account is allowed to execute any command
    if (currentMode === 'private') {
      if (!isPaired) {
        // Section 2: Other users must not execute any normal bot command.
        // Unauthorized messages should be silently ignored.
        return {
          allowed: false,
          reason: 'private_mode',
          silent: true
        };
      }
      // Paired account in private mode can execute all eligible commands
      return { allowed: true, isPaired: true };
    }

    // 3. Public Mode: Normal command permission rules apply
    if (plugin) {
      const isOwnerUser = scoped ? isPaired : (isPaired || permissions.isOwner(senderJid, config, sock?.user?.id));

      const permResult = permissions.validatePermissions({
        plugin,
        senderJid,
        chatJid: rawMessage?.key?.remoteJid,
        isGroupChat,
        isSenderOwner: isOwnerUser,
        isSenderAdmin,
        isBotAdminUser,
        botMode: currentMode
      });
      return { ...permResult, isPaired };
    }

    return { allowed: true };
  }
}

const modeService = new ModeService();
module.exports = modeService;
