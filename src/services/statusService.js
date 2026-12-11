const fs = require('fs');
const path = require('path');
const db = require('../database/db');
const logger = require('../helpers/logger');

let downloadMediaMessage = null;
try {
  ({ downloadMediaMessage } = require('@whiskeysockets/baileys'));
} catch (e) {
  downloadMediaMessage = null;
}

const DEFAULTS = {
  autoView: false,
  autoLike: false,
  autoSave: false,
  autoReply: false,
  reactionEmoji: '❤️',
  replyText: ''
};

const DIAG_FILE = path.join(process.cwd(), 'temp', 'status-diag.log');

class StatusService {
  constructor() {
    this.processedStatusIds = new Set();
    this.maxCacheSize = 3000;
  }

  diag(message) {
    try {
      fs.appendFileSync(DIAG_FILE, `[${new Date().toISOString()}] ${message}\n`);
    } catch (e) {}
  }

  /**
   * Returns merged Status Automation settings from persistent storage
   */
  getStatus() {
    try {
      const automation = db.getSettings()?.automation || {};
      const merged = { ...DEFAULTS, ...(automation.status || {}) };
      if (!automation.status && typeof automation.autostatusview === 'boolean') {
        merged.autoView = automation.autostatusview;
      }
      return merged;
    } catch (e) {
      return { ...DEFAULTS };
    }
  }

  /**
   * Persists a partial Status Automation settings update
   */
  updateStatus(update) {
    db.updateSettings((s) => {
      if (!s.automation) s.automation = {};
      if (!s.automation.status) s.automation.status = {};
      Object.assign(s.automation.status, update);
      if ('autoView' in update) {
        s.automation.autostatusview = Boolean(update.autoView);
      }
    });
    db.saveNow();
    return this.getStatus();
  }

  isAnyEnabled() {
    const s = this.getStatus();
    return Boolean(s.autoView || s.autoLike || s.autoSave || (s.autoReply && s.replyText));
  }

  activeCount() {
    const s = this.getStatus();
    let count = 0;
    if (s.autoView) count++;
    if (s.autoLike) count++;
    if (s.autoSave) count++;
    if (s.autoReply && s.replyText) count++;
    return count;
  }

  async setFeature(feature, enabled) {
    const allowed = ['autoView', 'autoLike', 'autoSave', 'autoReply'];
    if (!allowed.includes(feature)) throw new Error(`Unknown status feature: ${feature}`);
    const state = Boolean(enabled);

    if (feature === 'autoReply' && state && !this.getStatus().replyText) {
      throw new Error('Set a reply text first with .statusreply <text>');
    }

    this.updateStatus({ [feature]: state });
    logger.info(`[StatusAutomation] ${feature} ${state ? 'ENABLED' : 'DISABLED'}`);
    return this.getStatus();
  }

  /**
   * Master switch: enables or disables all Status Automation features together
   */
  async setAll(enabled) {
    const state = Boolean(enabled);
    const current = this.getStatus();
    this.updateStatus({
      autoView: state,
      autoLike: state,
      autoSave: state,
      autoReply: state && Boolean(current.replyText)
    });
    logger.info(`[StatusAutomation] Master switch ${state ? 'ENABLED (ALL ON)' : 'DISABLED (ALL OFF)'}`);
    return this.getStatus();
  }

  setReactionEmoji(emoji) {
    return this.updateStatus({ reactionEmoji: emoji });
  }

  setReplyText(text) {
    return this.updateStatus({ replyText: text });
  }

  unwrap(msg) {
    if (!msg) return {};
    if (msg.ephemeralMessage?.message) return this.unwrap(msg.ephemeralMessage.message);
    if (msg.viewOnceMessage?.message) return this.unwrap(msg.viewOnceMessage.message);
    if (msg.viewOnceMessageV2?.message) return this.unwrap(msg.viewOnceMessageV2.message);
    if (msg.documentWithCaptionMessage?.message) return this.unwrap(msg.documentWithCaptionMessage.message);
    return msg;
  }

  inspectMedia(rawMessage) {
    if (!rawMessage?.message) return { type: null, mimetype: null };
    const m = this.unwrap(rawMessage.message);
    if (m.imageMessage) return { type: 'image', mimetype: m.imageMessage.mimetype || 'image/jpeg' };
    if (m.videoMessage) return { type: 'video', mimetype: m.videoMessage.mimetype || 'video/mp4' };
    return { type: null, mimetype: null };
  }

  recordStatusId(id) {
    if (!id) return;
    this.processedStatusIds.add(id);
    if (this.processedStatusIds.size > this.maxCacheSize) {
      const iterator = this.processedStatusIds.values();
      for (let i = 0; i < 500; i++) {
        const val = iterator.next().value;
        if (val) this.processedStatusIds.delete(val);
      }
    }
  }

  /**
   * Main entry point for a status@broadcast upsert message
   */
  async processIncomingStatus(sock, rawMessage) {
    try {
      if (!sock || !rawMessage?.key) return;
      const key = rawMessage.key;
      if (key.remoteJid !== 'status@broadcast') return;
      if (key.fromMe) return;
      if (!key.id || this.processedStatusIds.has(key.id)) return;
      if (!rawMessage.message) return;

      const unwrapped = this.unwrap(rawMessage.message);
      const hasStatusContent = Boolean(
        unwrapped.conversation ||
        unwrapped.extendedTextMessage ||
        unwrapped.imageMessage ||
        unwrapped.videoMessage ||
        unwrapped.audioMessage
      );
      if (!hasStatusContent) return;

      const cfg = this.getStatus();
      if (!this.isAnyEnabled()) return;

      // Mark as processed immediately so retries/duplicate upserts never double-save or double-react
      this.recordStatusId(key.id);

      const ghostService = require('./ghostService');
      const hideView = ghostService.isHidden('hideView');
      const canInteract = !hideView;
      const media = this.inspectMedia(rawMessage);
      const senderJid = key.participant || key.participantAlt || key.remoteJidAlt || '';

      this.diag(
        `status id=${key.id} from=${senderJid} type=${media.type || 'text'} ` +
        `view=${cfg.autoView && canInteract} like=${cfg.autoLike && canInteract} ` +
        `save=${cfg.autoSave && Boolean(media.type)} reply=${cfg.autoReply && Boolean(cfg.replyText) && canInteract} hideView=${hideView}`
      );

      if (cfg.autoView && canInteract) {
        await this.viewStatus(sock, key);
      }
      if (cfg.autoLike && canInteract) {
        await this.likeStatus(sock, key, cfg.reactionEmoji || '❤️');
      }
      if (cfg.autoSave && media.type) {
        await this.saveStatusMedia(sock, rawMessage, key, media);
      }
      if (cfg.autoReply && cfg.replyText && canInteract) {
        await this.replyToStatus(sock, rawMessage, key, cfg.replyText);
      }
    } catch (err) {
      logger.error(`Error in StatusService processIncomingStatus: ${err.message}`);
      this.diag(`error id=${rawMessage?.key?.id} err=${err.message}`);
    }
  }

  async viewStatus(sock, key) {
    try {
      await sock.readMessages([key]);
      this.diag(`viewed id=${key.id}`);
    } catch (e) {
      this.diag(`view-failed id=${key.id} err=${e.message}`);
    }
  }

  async likeStatus(sock, key, emoji) {
    const payload = { react: { text: emoji, key } };
    const statusJidList = [...new Set([key.participant, key.participantAlt, key.remoteJidAlt].filter(Boolean))];
    try {
      await sock.sendMessage('status@broadcast', payload, statusJidList.length ? { statusJidList } : {});
      this.diag(`liked id=${key.id} emoji=${emoji}`);
    } catch (firstErr) {
      try {
        await sock.sendMessage('status@broadcast', payload);
        this.diag(`liked-fallback id=${key.id} emoji=${emoji}`);
      } catch (secondErr) {
        this.diag(`like-failed id=${key.id} err=${secondErr.message}`);
      }
    }
  }

  async replyToStatus(sock, rawMessage, key, replyText) {
    const target = key.participant || key.participantAlt || key.remoteJidAlt;
    if (!target) return;
    try {
      await sock.sendMessage(target, { text: replyText }, { quoted: rawMessage });
      this.diag(`replied id=${key.id} to=${target}`);
    } catch (firstErr) {
      try {
        await sock.sendMessage(target, { text: replyText });
        this.diag(`replied-fallback id=${key.id} to=${target}`);
      } catch (secondErr) {
        this.diag(`reply-failed id=${key.id} to=${target} err=${secondErr.message}`);
      }
    }
  }

  resolveExtension(media) {
    const mime = String(media.mimetype || '').toLowerCase();
    if (media.type === 'video') return mime.includes('webm') ? 'webm' : 'mp4';
    if (mime.includes('png')) return 'png';
    if (mime.includes('webp')) return 'webp';
    if (mime.includes('gif')) return 'gif';
    return 'jpg';
  }

  async saveStatusMedia(sock, rawMessage, key, media) {
    try {
      if (!downloadMediaMessage) {
        this.diag(`save-skipped id=${key.id} reason=downloader-unavailable`);
        return;
      }

      const reuploadOpts = sock && typeof sock.updateMediaMessage === 'function'
        ? { reuploadRequest: sock.updateMediaMessage }
        : {};
      const buffer = await downloadMediaMessage(rawMessage, 'buffer', {}, reuploadOpts);
      if (!buffer || !buffer.length) {
        this.diag(`save-skipped id=${key.id} reason=empty-buffer`);
        return;
      }

      const dateStr = new Date().toISOString().slice(0, 10);
      const senderDigits = String(key.participant || key.participantAlt || key.remoteJidAlt || 'unknown')
        .split('@')[0]
        .replace(/[^0-9]/g, '') || 'unknown';
      const dir = path.join(process.cwd(), 'data', 'status_saves', dateStr, senderDigits);
      fs.mkdirSync(dir, { recursive: true });

      const safeId = String(key.id).replace(/[^A-Za-z0-9_-]/g, '') || `status_${Date.now()}`;
      const file = path.join(dir, `${safeId}.${this.resolveExtension(media)}`);
      if (fs.existsSync(file)) {
        this.diag(`save-skipped id=${key.id} reason=already-saved`);
        return;
      }

      fs.writeFileSync(file, buffer);
      this.diag(`saved id=${key.id} file=${path.relative(process.cwd(), file)}`);
      logger.info(`[StatusAutomation] Status ${media.type} saved: ${path.relative(process.cwd(), file)}`);
    } catch (e) {
      this.diag(`save-failed id=${key.id} err=${e.message}`);
    }
  }

  getStatusSummary() {
    const s = this.getStatus();
    return {
      settings: s,
      activeCount: this.activeCount(),
      total: 4,
      processedCount: this.processedStatusIds.size
    };
  }
}

module.exports = new StatusService();
