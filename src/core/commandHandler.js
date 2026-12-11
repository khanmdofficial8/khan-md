const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const logger = require('../helpers/logger');
const pluginLoader = require('./pluginLoader');
const permissions = require('./permissions');
const channelPromotionService = require('../services/channelPromotionService');
const { formatError, formatPermissionNotice } = require('../helpers/formatters');

const REPLY_IMAGE = path.join(__dirname, '..', '..', 'assets', 'reply-card.png');
const MAX_CAPTION = 1000;
let replyImageBuffer = null;
const getReplyImage = () => {
  if (!replyImageBuffer) replyImageBuffer = fs.readFileSync(REPLY_IMAGE);
  return replyImageBuffer;
};

class CommandHandler {
  constructor() {
    this.cooldowns = new Map();
  }

  /**
   * Checks if user is on cooldown for a command
   * Returns remaining seconds or 0 if not on cooldown
   */
  checkCooldown(userId, commandName, cooldownSeconds) {
    if (!cooldownSeconds || cooldownSeconds <= 0) return 0;
    const key = `${userId}:${commandName}`;
    const now = Date.now();
    const lastExecuted = this.cooldowns.get(key);

    if (lastExecuted) {
      const elapsed = (now - lastExecuted) / 1000;
      if (elapsed < cooldownSeconds) {
        return Math.ceil(cooldownSeconds - elapsed);
      }
    }

    if (this.cooldowns.size >= 10000) {
      const oldestKey = this.cooldowns.keys().next().value;
      if (oldestKey) this.cooldowns.delete(oldestKey);
    }
    this.cooldowns.set(key, now);
    return 0;
  }

  clearCooldowns() {
    this.cooldowns.clear();
  }

  /**
   * Main entry point to process a message
   */
  async handle({ sock, rawMessage, messageInfo }) {
    try {
      if (sock) {
        channelPromotionService.wrapSocket(sock);
      }
      const {
        from,
        sender,
        senderNumber,
        body,
        isGroup,
        groupMetadata,
        isSenderOwner,
        isSenderAdmin,
        isBotAdminUser,
        scoped = false,
        sessionId = null
      } = messageInfo;

      if (!body || typeof body !== 'string') return;

      const trimmedBody = body.trim();
      const prefix = config.prefix;

      // Ensure message starts with designated prefix
      if (!trimmedBody.startsWith(prefix)) {
        return;
      }

      // Parse command and arguments
      const withoutPrefix = trimmedBody.slice(prefix.length).trim();
      if (!withoutPrefix) return;

      const args = withoutPrefix.split(/\s+/);
      const commandName = args.shift().toLowerCase();
      const text = args.join(' ');

      // Lookup plugin
      let plugin = pluginLoader.getCommand(commandName);
      if (!plugin) {
        // Auto-refresh plugin registry if a new command file was added dynamically
        try {
          pluginLoader.loadAll();
          plugin = pluginLoader.getCommand(commandName);
        } catch (e) {}
      }

      if (!plugin) {
        // Unknown command - silently ignore to avoid spamming chat
        return;
      }

      // Central Mode & Access Control Middleware
      const modeService = require('../services/modeService');
      const accessCheck = modeService.validateAccess({
        commandName,
        plugin,
        rawMessage,
        sock,
        senderJid: sender,
        isSenderAdmin,
        isBotAdminUser,
        isGroupChat: isGroup,
        isExplicitPaired: Boolean(rawMessage?.key?.fromMe),
        scoped,
        sessionId
      });

      if (!accessCheck.allowed) {
        if (accessCheck.silent) return;

        const replyText = accessCheck.reason === 'admin_only' || accessCheck.reason === 'owner_only'
          ? formatPermissionNotice(accessCheck.message)
          : formatError(accessCheck.message);

        await sock.sendMessage(from, { text: replyText }, { quoted: rawMessage });
        return;
      }

      // Check cooldown (Owners are exempted from cooldown)
      if (!isSenderOwner) {
        const remainingCd = this.checkCooldown(senderNumber, plugin.name, plugin.cooldown);
        if (remainingCd > 0) {
          const cdMsg = `⏳ *Cooldown:* Please wait ${remainingCd}s before using *${prefix}${plugin.name}* again.`;
          await sock.sendMessage(from, { text: cdMsg }, { quoted: rawMessage });
          return;
        }
      }

      // Log execution
      logger.cmd(plugin.name, senderNumber, isGroup);

      // Context helper: robust reply function with fallback for self-chats
      // String replies are delivered as captions on the reply card image,
      // matching the .menu / .allmenu style. Overlong text stays a plain message.
      const reply = async (content) => {
        let payload = typeof content === 'string' ? { text: content } : content;
        if (typeof content === 'string' && content.length > 0 && content.length <= MAX_CAPTION) {
          try {
            payload = { image: getReplyImage(), mimetype: 'image/png', caption: content };
          } catch (imgErr) {
            logger.warn(`Reply card image unavailable: ${imgErr.message}`);
          }
        }
        try {
          const res = await sock.sendMessage(from, payload, { quoted: rawMessage });
          return res;
        } catch (quoteErr) {
          logger.warn(`Quoted reply failed (${quoteErr.message}), sending direct response.`);
          const res = await sock.sendMessage(from, payload);
          return res;
        }
      };

      // Build execution context
      const context = {
        sock,
        rawMessage,
        messageInfo,
        from,
        sender,
        senderNumber,
        isGroup,
        groupMetadata,
        isOwner: isSenderOwner,
        isSenderOwner,
        isPairedAccount: accessCheck.isPaired || false,
        scoped,
        sessionId,
        isAdmin: isSenderAdmin,
        isSenderAdmin,
        isBotAdmin: isBotAdminUser,
        isBotAdminUser,
        command: commandName,
        args,
        text,
        reply,
        config,
        pluginLoader
      };

      // Execute plugin
      await plugin.execute(context);
    } catch (err) {
      logger.error(`Error executing command: ${err.message}`, err);
      try {
        const errorReply = formatError(err.message || 'An unexpected error occurred while executing the command.');
        await sock.sendMessage(messageInfo.from, { text: errorReply }, { quoted: rawMessage });
      } catch (sendErr) {
        logger.error(`Failed to dispatch error response: ${sendErr.message}`);
      }
    }
  }
}

module.exports = new CommandHandler();
