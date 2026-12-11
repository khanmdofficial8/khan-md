const db = require('../database/db');
const logger = require('../helpers/logger');
const fs = require('fs');
const path = require('path');

const DIAG_FILE = path.join(__dirname, '..', '..', 'temp', 'ghost-diag.log');

const FEATURE_KEYS = ['hideOnline', 'hideSeen', 'hideTyping', 'hideRecording', 'hideView'];

const FEATURE_LABELS = {
  hideOnline: 'Hide Online',
  hideSeen: 'Hide Seen',
  hideTyping: 'Hide Typing',
  hideRecording: 'Hide Recording',
  hideView: 'Hide Status View'
};

const DEFAULTS = FEATURE_KEYS.reduce((acc, k) => ({ ...acc, [k]: false }), {});

class GhostService {
  constructor() {
    this._guardTimer = null;
    this._guardSock = null;
    this.guardIntervalMs = 5 * 60 * 1000;
  }

  diag(message) {
    try {
      fs.appendFileSync(DIAG_FILE, `[${new Date().toISOString()}] ${message}\n`);
    } catch (e) {}
  }

  /**
   * Returns the merged Ghost Mode settings from persistent storage
   */
  getGhost() {
    try {
      const automation = db.getSettings()?.automation || {};
      return { ...DEFAULTS, ...(automation.ghost || {}) };
    } catch (e) {
      return { ...DEFAULTS };
    }
  }

  isHidden(feature) {
    if (!FEATURE_KEYS.includes(feature)) return false;
    return Boolean(this.getGhost()[feature]);
  }

  isFullyActive() {
    const ghost = this.getGhost();
    return FEATURE_KEYS.every((k) => ghost[k]);
  }

  activeCount() {
    const ghost = this.getGhost();
    return FEATURE_KEYS.filter((k) => ghost[k]).length;
  }

  /**
   * True only when the Baileys websocket for this account is actually open.
   * Privacy operations are refused on a disconnected/mock socket.
   */
  isSocketLive(sock) {
    if (!sock || !sock.user) return false;
    try {
      if (sock.ws && typeof sock.ws.isOpen === 'boolean') return sock.ws.isOpen;
    } catch (e) {}
    return true;
  }

  _requirePrivacyApi(sock) {
    if (!this.isSocketLive(sock)) {
      throw new Error('WhatsApp is not connected — privacy operation aborted.');
    }
    if (
      typeof sock.updateLastSeenPrivacy !== 'function' ||
      typeof sock.updateOnlinePrivacy !== 'function' ||
      typeof sock.updateReadReceiptsPrivacy !== 'function' ||
      typeof sock.fetchPrivacySettings !== 'function'
    ) {
      throw new Error('This WhatsApp library build cannot change account privacy.');
    }
  }

  _getPrivacyBackup() {
    try {
      return db.getSettings()?.automation?.ghostPrivacyBackup || null;
    } catch (e) {
      return null;
    }
  }

  /**
   * Captures the user's original privacy values exactly once, before the first
   * modification, so `.ghostmode off` can restore them.
   */
  async _ensurePrivacyBackup(sock) {
    const existing = this._getPrivacyBackup();
    if (existing) return existing;

    const current = await sock.fetchPrivacySettings(true);
    const backup = {
      last: current?.last || 'all',
      online: current?.online || 'all',
      readReceipts: current?.readreceipts || 'all'
    };
    db.updateSettings((s) => {
      if (!s.automation) s.automation = {};
      s.automation.ghostPrivacyBackup = backup;
    });
    db.saveNow();
    this.diag(`privacy-backup captured ${JSON.stringify(backup)}`);
    return backup;
  }

  /**
   * Fresh server read-back of the account privacy categories (force refresh).
   */
  async readPrivacyState(sock) {
    const dict = await sock.fetchPrivacySettings(true);
    return {
      last: dict?.last ?? null,
      online: dict?.online ?? null,
      readReceipts: dict?.readreceipts ?? null
    };
  }

  /**
   * Account-wide online / last-seen privacy (server IQ, applies to every device
   * on the account, including the primary phone).
   */
  async _applyOnlinePrivacy(sock, hide) {
    this._requirePrivacyApi(sock);
    const backup = this._getPrivacyBackup();
    const resolved = hide
      ? await this._ensurePrivacyBackup(sock)
      : (backup || { last: 'all', online: 'all', readReceipts: 'all' });
    const last = hide ? 'none' : (resolved.last || 'all');
    const online = hide ? 'match_last_seen' : (resolved.online || 'all');

    await sock.updateLastSeenPrivacy(last);
    await sock.updateOnlinePrivacy(online);

    const verified = await this.readPrivacyState(sock);
    const matches = verified.last === last && verified.online === online;
    this.diag(`privacy-online sent last=${last} online=${online} verified=${JSON.stringify(verified)} matches=${matches}`);
    if (!matches) logger.warn(`[GhostMode] Last-seen/online verification mismatch: ${JSON.stringify(verified)}`);
    return verified;
  }

  /**
   * Account-wide read-receipt privacy. 'none' stops the whole account (phone
   * included) from sending read receipts; disabled restores the backup value.
   */
  async _applySeenPrivacy(sock, hide) {
    this._requirePrivacyApi(sock);
    const backup = this._getPrivacyBackup();
    const resolved = hide
      ? await this._ensurePrivacyBackup(sock)
      : (backup || { last: 'all', online: 'all', readReceipts: 'all' });
    const value = hide ? 'none' : (resolved.readReceipts || 'all');

    await sock.updateReadReceiptsPrivacy(value);

    const verified = await this.readPrivacyState(sock);
    const matches = verified.readReceipts === value;
    this.diag(`privacy-readreceipts sent=${value} verified=${JSON.stringify(verified)} matches=${matches}`);
    if (!matches) logger.warn(`[GhostMode] Read-receipt verification mismatch: ${JSON.stringify(verified)}`);
    return verified;
  }

  /**
   * Enforces enabled privacy categories from stored Ghost settings.
   * Called on every (re)connect; disabled categories are left untouched so
   * user-configured phone privacy settings are never overwritten.
   */
  async applyAccountPrivacy(sock) {
    if (!this.isSocketLive(sock)) {
      this.diag('privacy-apply skipped: socket not connected');
      return null;
    }
    const ghost = this.getGhost();
    const result = { online: null, seen: null };
    if (ghost.hideOnline) {
      try {
        result.online = await this._applyOnlinePrivacy(sock, true);
      } catch (e) {
        this.diag(`privacy online failed err=${e.message}`);
        logger.warn(`[GhostMode] Last-seen/online privacy failed: ${e.message}`);
      }
    }
    if (ghost.hideSeen) {
      try {
        result.seen = await this._applySeenPrivacy(sock, true);
      } catch (e) {
        this.diag(`privacy readreceipts failed err=${e.message}`);
        logger.warn(`[GhostMode] Read-receipt privacy failed: ${e.message}`);
      }
    }
    return result;
  }

  /**
   * Periodic drift correction: if the account privacy state no longer matches
   * Ghost settings (e.g. the phone's WhatsApp app changed it), re-apply.
   * Keeps the companion session and the primary phone consistent.
   */
  startPrivacyGuard(sock) {
    this.stopPrivacyGuard();
    const ghost = this.getGhost();
    if (!ghost.hideOnline && !ghost.hideSeen) {
      this.diag('privacy-guard: no account privacy features enabled');
      return;
    }
    if (!this.isSocketLive(sock)) {
      this.diag('privacy-guard: socket not live, skipped');
      return;
    }
    this._guardSock = sock;
    const timer = setInterval(() => {
      this._guardTick().catch((e) => this.diag(`privacy-guard tick error ${e.message}`));
    }, this.guardIntervalMs);
    if (timer.unref) timer.unref();
    this._guardTimer = timer;
    this.diag(`privacy-guard started interval=${this.guardIntervalMs}ms`);
  }

  stopPrivacyGuard() {
    if (this._guardTimer) {
      clearInterval(this._guardTimer);
      this._guardTimer = null;
      this.diag('privacy-guard stopped');
    }
    this._guardSock = null;
  }

  async _guardTick() {
    const sock = this._guardSock;
    const ghost = this.getGhost();
    if (!ghost.hideOnline && !ghost.hideSeen) {
      this.stopPrivacyGuard();
      return;
    }
    if (!this.isSocketLive(sock)) {
      this.diag('privacy-guard tick skipped: socket not live');
      return;
    }
    const state = await this.readPrivacyState(sock);
    const drift = [];
    if (ghost.hideOnline) {
      if (state.last !== 'none') drift.push(`last=${state.last}`);
      if (state.online !== 'match_last_seen') drift.push(`online=${state.online}`);
    }
    if (ghost.hideSeen && state.readReceipts !== 'none') drift.push(`receipts=${state.readReceipts}`);
    if (!drift.length) {
      this.diag(`privacy-guard ok ${JSON.stringify(state)}`);
      return;
    }
    this.diag(`privacy-guard drift detected (${drift.join(',')}) — reapplying`);
    await this.applyAccountPrivacy(sock);
  }

  /**
   * Toggles a single Ghost Mode feature. For account-privacy features the real
   * server operation runs first; the setting is persisted only if it succeeds.
   * Privacy categories are independent (toggling one never rewrites the other).
   */
  async setFeature(feature, enabled, sock = null) {
    if (!FEATURE_KEYS.includes(feature)) {
      throw new Error(`Unknown ghost feature: ${feature}`);
    }
    const state = Boolean(enabled);
    let privacy = null;

    if (feature === 'hideOnline') privacy = await this._applyOnlinePrivacy(sock, state);
    if (feature === 'hideSeen') privacy = await this._applySeenPrivacy(sock, state);

    db.updateSettings((s) => {
      if (!s.automation) s.automation = {};
      if (!s.automation.ghost) s.automation.ghost = {};
      s.automation.ghost[feature] = state;
    });
    db.saveNow();

    if (feature === 'hideOnline') {
      await this._applyOnlinePresence(state, sock);
    }
    if (feature === 'hideTyping' && state) {
      await this._stopTyping(sock);
    }
    if (feature === 'hideOnline' || feature === 'hideSeen') {
      this.startPrivacyGuard(sock);
    }

    logger.info(`[GhostMode] ${FEATURE_LABELS[feature]} ${state ? 'ENABLED' : 'DISABLED'}`);
    return { ghost: this.getGhost(), privacy };
  }

  /**
   * Master switch: applies/restores both account privacy categories, sets every
   * Ghost flag, and applies presence + typing side effects.
   */
  async setAll(enabled, sock = null) {
    const state = Boolean(enabled);
    const privacy = { online: null, seen: null };
    const errors = [];

    try {
      privacy.online = await this._applyOnlinePrivacy(sock, state);
    } catch (e) {
      errors.push(`online/last-seen: ${e.message}`);
      this.diag(`privacy online failed err=${e.message}`);
    }
    try {
      privacy.seen = await this._applySeenPrivacy(sock, state);
    } catch (e) {
      errors.push(`read receipts: ${e.message}`);
      this.diag(`privacy seen failed err=${e.message}`);
    }

    if (errors.length) {
      throw new Error(`Account privacy update failed (${errors.join('; ')})`);
    }

    db.updateSettings((s) => {
      if (!s.automation) s.automation = {};
      if (!s.automation.ghost) s.automation.ghost = {};
      for (const key of FEATURE_KEYS) s.automation.ghost[key] = state;
    });
    db.saveNow();

    if (state) {
      await this._stopTyping(sock);
      await this._applyOnlinePresence(true, sock);
    } else {
      await this._applyOnlinePresence(false, sock);
    }
    if (state) {
      this.startPrivacyGuard(sock);
    } else {
      this.stopPrivacyGuard();
    }

    logger.info(`[GhostMode] Master switch ${state ? 'ENABLED (ALL ON)' : 'DISABLED (ALL OFF)'}`);
    return { ghost: this.getGhost(), privacy };
  }

  async _applyOnlinePresence(hide, sock) {
    if (!sock || typeof sock.sendPresenceUpdate !== 'function') {
      this.diag(`online-presence skipped: no socket`);
      return;
    }
    const type = hide ? 'unavailable' : 'available';
    try {
      await sock.sendPresenceUpdate(type);
      this.diag(`online-presence sent type=${type} hide=${hide}`);
    } catch (e) {
      this.diag(`online-presence failed type=${type} err=${e.message}`);
      logger.debug(`[GhostMode] Presence update failed: ${e.message}`);
    }
  }

  async _stopTyping(sock) {
    try {
      const autoTypingService = require('./autoTypingService');
      autoTypingService.stopBackground(sock);
    } catch (e) {}
  }

  /**
   * Hooks the Baileys socket so hidden presence/read actions are never emitted,
   * even by other services (Auto Typing, status viewing, etc).
   * Note: Baileys announces initial 'available' internally from its own closure
   * (chats.js) based on markOnlineOnConnect — connection.js passes that flag
   * from this service, so the initial announce is already policy-driven.
   */
  wrapSocket(sock) {
    if (!sock || sock.__ghostModeWrapped) return sock;
    const self = this;

    if (typeof sock.sendPresenceUpdate === 'function') {
      const originalPresence = sock.sendPresenceUpdate.bind(sock);
      sock.sendPresenceUpdate = async function (type, jid) {
        let ghost = null;
        try {
          ghost = self.getGhost();
          if (ghost.hideOnline && type === 'available') {
            self.diag(`suppressed presence type=available hideOnline=true`);
            return;
          }
          if (ghost.hideTyping && type === 'composing') {
            self.diag(`suppressed presence type=composing jid=${jid || ''} hideTyping=true`);
            return;
          }
          if (ghost.hideRecording && type === 'recording') {
            self.diag(`suppressed presence type=recording jid=${jid || ''} hideRecording=true`);
            return;
          }
        } catch (e) {}
        if (['available', 'unavailable', 'composing', 'recording'].includes(type)) {
          self.diag(`forwarded presence type=${type} jid=${jid || ''} ghost=${JSON.stringify(ghost || {})}`);
        }
        return originalPresence(type, jid);
      };
    }

    if (typeof sock.readMessages === 'function') {
      const originalRead = sock.readMessages.bind(sock);
      sock.readMessages = async function (keys) {
        try {
          const ghost = self.getGhost();
          let list = Array.isArray(keys) ? keys : [keys];
          const isStatus = (k) => k && k.remoteJid === 'status@broadcast';
          if (ghost.hideSeen) {
            const before = list.length;
            list = list.filter((k) => isStatus(k));
            if (list.length !== before) self.diag(`readMessages: dropped ${before - list.length} chat receipt(s) hideSeen=true`);
          }
          if (ghost.hideView) {
            const before = list.length;
            list = list.filter((k) => !isStatus(k));
            if (list.length !== before) self.diag(`readMessages: dropped ${before - list.length} status receipt(s) hideView=true`);
          }
          if (!list.length) return;
          return originalRead(list);
        } catch (e) {
          return originalRead(keys);
        }
      };
    }

    if (typeof sock.sendReceipts === 'function') {
      const originalSendReceipts = sock.sendReceipts.bind(sock);
      sock.sendReceipts = async function (keys, type) {
        try {
          const ghost = self.getGhost();
          let list = Array.isArray(keys) ? keys : [keys];
          if (type === 'read' || type === 'read-self') {
            if (ghost.hideSeen) {
              list = list.filter((k) => k && k.remoteJid === 'status@broadcast');
              self.diag(`sendReceipts: hideSeen filtered ${type} receipts`);
            }
            if (ghost.hideView) {
              list = list.filter((k) => !k || k.remoteJid !== 'status@broadcast');
              self.diag(`sendReceipts: hideView filtered status ${type} receipts`);
            }
          }
          if (!list.length) return;
          return originalSendReceipts(list, type);
        } catch (e) {
          return originalSendReceipts(keys, type);
        }
      };
    }

    if (typeof sock.sendReceipt === 'function') {
      const originalSendReceipt = sock.sendReceipt.bind(sock);
      sock.sendReceipt = async function (jid, participant, messageIds, type) {
        try {
          const ghost = self.getGhost();
          if (type === 'read' || type === 'read-self') {
            if (ghost.hideSeen && jid !== 'status@broadcast') {
              self.diag(`sendReceipt: dropped chat ${type} receipt jid=${jid}`);
              return;
            }
            if (ghost.hideView && jid === 'status@broadcast') {
              self.diag(`sendReceipt: dropped status ${type} receipt`);
              return;
            }
          }
        } catch (e) {}
        return originalSendReceipt(jid, participant, messageIds, type);
      };
    }

    sock.__ghostModeWrapped = true;
    this.diag(`hooks-installed user=${sock.user?.id || 'unknown'} ghost=${JSON.stringify(this.getGhost())}`);
    logger.debug('[GhostMode] Socket presence/read hooks installed');
    return sock;
  }

  /**
   * Re-applies account privacy + online-hiding policy after every (re)connection.
   * A second 'unavailable' is sent shortly after open because the server
   * occasionally ignores the first presence node during session bootstrap.
   */
  async applyOnConnect(sock) {
    const privacy = await this.applyAccountPrivacy(sock);
    if (privacy) this.diag(`connect-privacy result ${JSON.stringify(privacy)}`);
    this.startPrivacyGuard(sock);

    if (!this.isHidden('hideOnline')) {
      this.diag('connect-policy: hideOnline=false (available announced by Baileys)');
      return;
    }
    await this._applyOnlinePresence(true, sock);

    // The server occasionally drops the bootstrap presence node — re-assert it.
    for (const delay of [4000, 12000]) {
      const timer = setTimeout(() => {
        if (!this.isHidden('hideOnline')) return;
        this._applyOnlinePresence(true, sock);
      }, delay);
      if (timer.unref) timer.unref();
    }
  }

  getStatusSummary() {
    const ghost = this.getGhost();
    return {
      ghost,
      allActive: FEATURE_KEYS.every((k) => ghost[k]),
      activeCount: FEATURE_KEYS.filter((k) => ghost[k]).length,
      total: FEATURE_KEYS.length,
      labels: { ...FEATURE_LABELS }
    };
  }
}

module.exports = new GhostService();
