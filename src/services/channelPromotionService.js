/**
 * KHAN MD — Global WhatsApp Channel Promotion Service
 * Developer: MOAZZAM
 * 
 * Automatically attaches official WhatsApp Channel promotion & native action preview
 * to every eligible outgoing user-facing message WITHOUT displaying any raw URL in the message body.
 */

const config = require('../config/config');
const logger = require('../helpers/logger');

class ChannelPromotionService {
  constructor() {
    this.channelUrl = config.channelUrl || 'https://whatsapp.com/channel/0029Vb92kTaDjiOee0phEv3N';
    this.channelJid = config.channelJid || '120363433034449857@newsletter';
    this.channelName = config.channelName || 'KHAN MD OFFICIAL CHANNEL';
    this.channelButtonText = config.channelButtonText || 'VIEW CHANNEL';

    // Cached thumbnail buffer and preview metadata
    this.cachedThumbnail = null;
    this.cachedPreview = null;
    this.isPreCaching = false;
  }

  /**
   * Generates official WhatsApp Channel Attribution contextInfo
   */
  getChannelContextInfo(existingContextInfo = {}) {
    return {
      ...(existingContextInfo || {}),
      forwardingScore: 1,
      isForwarded: true,
      forwardedNewsletterMessageInfo: {
        newsletterJid: this.channelJid,
        serverMessageId: 1,
        newsletterName: this.channelName
      }
    };
  }

  /**
   * Pre-caches the official channel thumbnail buffer on startup
   */
  async preCacheChannelMetadata() {
    if (this.cachedThumbnail || this.isPreCaching) return;
    this.isPreCaching = true;
    try {
      const baileys = require('@whiskeysockets/baileys');
      if (typeof baileys.getUrlInfo === 'function') {
        const info = await baileys.getUrlInfo(this.channelUrl);
        if (info && info.jpegThumbnail) {
          this.cachedThumbnail = info.jpegThumbnail;
          this.cachedPreview = {
            'canonical-url': this.channelUrl,
            'matched-text': this.channelUrl,
            title: this.channelName,
            description: info.description || 'Follow KHAN MD Official WhatsApp Channel',
            jpegThumbnail: info.jpegThumbnail,
            previewType: 0
          };
          logger.info(`[ChannelPromotion] Pre-cached official channel thumbnail (${this.cachedThumbnail.length} bytes)`);
        }
      }
    } catch (err) {
      logger.debug(`[ChannelPromotion] Metadata pre-cache notice: ${err.message}`);
    } finally {
      this.isPreCaching = false;
    }
  }

  /**
   * Safe no-op for backwards compatibility
   */
  async getChannelPreview() {
    return this.cachedPreview || this.getLinkPreviewPayload();
  }

  /**
   * Cleans any accidental raw channel URL from message text
   * to guarantee zero visible raw URL in message bodies or captions.
   */
  cleanText(text) {
    if (!text || typeof text !== 'string') return '';
    return text
      .replace(/https?:\/\/whatsapp\.com\/channel\/[a-zA-Z0-9_-]+/gi, '')
      .replace(/VIEW\s+CHANNEL/gi, '')
      .trim();
  }

  /**
   * Generates the native CTA URL button object for Baileys NativeFlowMessage
   */
  getCtaButton() {
    return {
      name: 'cta_url',
      buttonParamsJson: JSON.stringify({
        display_text: this.channelButtonText,
        url: this.channelUrl,
        merchant_url: this.channelUrl
      })
    };
  }

  /**
   * Builds the clean linkPreview metadata object (WITHOUT raw URL in text)
   */
  getLinkPreviewPayload() {
    return {
      'canonical-url': this.channelUrl,
      'matched-text': this.channelUrl,
      title: this.channelName,
      description: 'Follow KHAN MD Official WhatsApp Channel',
      jpegThumbnail: this.cachedThumbnail || null,
      previewType: 0
    };
  }

  /**
   * Dispatches clean message with native channel attribution (JID only)
   */
  async sendPromotedMessage({ sock, originalSendMessage, jid, text, options = {} }) {
    const cleanBody = this.cleanText(text);

    const messagePayload = {
      text: cleanBody,
      contextInfo: this.getChannelContextInfo(options.contextInfo)
    };

    if (options.mentions && options.mentions.length > 0) {
      messagePayload.contextInfo.mentionedJid = options.mentions;
    }

    // Deliver via standard reliable sendMessage to ensure zero drops on personal/MD accounts
    return await originalSendMessage(jid, messagePayload, options);
  }

  /**
   * Wraps a Baileys socket instance so all sock.sendMessage calls pass through
   * the centralized Channel Promotion engine.
   */
  wrapSocket(sock) {
    if (!sock || sock.__channelPromotionWrapped) {
      return sock;
    }

    const originalSendMessage = sock.sendMessage.bind(sock);
    const self = this;

    sock.sendMessage = async function (jid, content, options = {}) {
      return await self.handleOutgoingMessage({
        sock,
        originalSendMessage,
        jid,
        content,
        options
      });
    };

    sock.__channelPromotionWrapped = true;
    logger.debug('[ChannelPromotion] Socket sendMessage hooked for global promotion');
    return sock;
  }

  /**
   * Central handler processing all outgoing messages
   */
  async handleOutgoingMessage({ sock, originalSendMessage, jid, content, options = {} }) {
    // Lazy-require autoReactService to avoid circular dependency
    let autoReactService = null;
    try {
      autoReactService = require('./autoReactService');
    } catch (e) {}

    const trackBotId = (res) => {
      if (res && res.key && res.key.id && autoReactService) {
        autoReactService.recordBotMessageId(res.key.id);
      }
    };

    // 1. Bypass non-user facing or internal control messages
    if (!content) {
      const res = await originalSendMessage(jid, content, options);
      trackBotId(res);
      return res;
    }

    // Skip reaction emojis
    if (content.react) {
      return await originalSendMessage(jid, content, options);
    }

    // Skip message deletion stanzas
    if (content.delete) {
      return await originalSendMessage(jid, content, options);
    }

    // Skip status broadcasts
    if (jid === 'status@broadcast') {
      const res = await originalSendMessage(jid, content, options);
      trackBotId(res);
      return res;
    }

    // Skip internal channel promotion or explicitly bypassed messages
    if (options._isChannelPromotion || content._isChannelPromotion || options.skipChannelPromotion) {
      const res = await originalSendMessage(jid, content, options);
      trackBotId(res);
      return res;
    }

    // 2. Handle Text Messages (String or Object with text)
    if (typeof content === 'string') {
      content = { text: content };
    }

    if (content && typeof content.text === 'string') {
      const mergedOptions = {
        ...options,
        mentions: options.mentions || content.mentions || [],
        quoted: options.quoted || content.quoted
      };

      const res = await this.sendPromotedMessage({
        sock,
        originalSendMessage,
        jid,
        text: content.text,
        options: mergedOptions
      });
      trackBotId(res);
      return res;
    }

    // 3. Handle Media with Caption (Images & Videos)
    if (content && (content.image || content.video)) {
      // Ensure caption has NO raw URL
      if (typeof content.caption === 'string') {
        content.caption = this.cleanText(content.caption);
      }
      content.contextInfo = this.getChannelContextInfo(content.contextInfo);

      const res = await originalSendMessage(jid, content, options);
      trackBotId(res);
      return res;
    }

    // 4. Handle Media without Caption capability (Audio, Voice Notes, Stickers, Documents)
    if (content && (content.audio || content.ptt || content.sticker || content.document)) {
      content.contextInfo = this.getChannelContextInfo(content.contextInfo);

      const res = await originalSendMessage(jid, content, options);
      trackBotId(res);
      return res;
    }

    // 5. Default fallback for other message shapes (contacts, locations, etc.)
    if (content && typeof content === 'object' && !Buffer.isBuffer(content)) {
      content.contextInfo = this.getChannelContextInfo(content.contextInfo);
    }
    const res = await originalSendMessage(jid, content, options);
    trackBotId(res);
    return res;
  }
}

module.exports = new ChannelPromotionService();
