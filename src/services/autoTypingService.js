const db = require('../database/db');
const logger = require('../helpers/logger');
const fs = require('fs');
const path = require('path');

const PRESENCE_DIAG_FILE = path.join(process.cwd(), 'temp', 'presence-diag.log');
const MAX_TARGETS = 10;

/**
 * Continuous AutoTyping presence.
 *
 * While enabled, a single refresh loop per connected socket sends real
 * WhatsApp 'composing' chatstates to every known private chat every 3.5s.
 * The loop starts on connection open (or when .autotyping on runs) and only
 * stops on disable, disconnect, or socket replacement.
 */
class AutoTypingService {
  constructor() {
    // { sock, interval, startedAt }
    this._loop = null;
    this._ticking = false;
    this._tickCount = 0;

    // Canonical chat JIDs that receive the continuous presence
    this._targets = new Set();

    // Presence subscriptions are per-socket
    this._subscribedJids = new Set();
    this._pendingSubscribes = new Set();
    this._subscribedSocket = null;

    this._lastAvailableAt = 0;

    // WhatsApp presence expires after roughly 10 seconds
    this.refreshIntervalMs = 3500;
  }

  diag(message) {
    try {
      fs.appendFileSync(PRESENCE_DIAG_FILE, `[${new Date().toISOString()}] ${message}\n`);
    } catch (e) {}
  }

  /**
   * Resets subscription caches whenever the socket object changes (reconnects).
   */
  syncSocket(sock) {
    if (sock && this._subscribedSocket !== sock) {
      this._subscribedSocket = sock;
      this._subscribedJids.clear();
      this._pendingSubscribes.clear();
      this._lastAvailableAt = 0;
    }
  }

  async ensurePresenceSubscribed(sock, jid) {
    if (!sock || typeof sock.presenceSubscribe !== 'function') return false;
    this.syncSocket(sock);
    if (this._subscribedJids.has(jid)) return true;
    if (this._pendingSubscribes.has(jid)) {
      await new Promise((r) => setTimeout(r, 250));
      return this._subscribedJids.has(jid);
    }
    this._pendingSubscribes.add(jid);
    try {
      await Promise.race([
        sock.presenceSubscribe(jid),
        new Promise((_, reject) => setTimeout(() => reject(new Error('subscribe timeout')), 2000))
      ]);
      this._subscribedJids.add(jid);
      this.diag(`presence-subscribe ok jid=${jid}`);
      return true;
    } catch (e) {
      this.diag(`presence-subscribe failed jid=${jid} err=${e.message}`);
      return false;
    } finally {
      this._pendingSubscribes.delete(jid);
    }
  }

  async ensureAvailable(sock) {
    if (!sock || typeof sock.sendPresenceUpdate !== 'function') return;
    const now = Date.now();
    if (now - this._lastAvailableAt < 30000) return;
    try {
      await sock.sendPresenceUpdate('available');
      this._lastAvailableAt = now;
      this.diag('presence-available refreshed');
    } catch (e) {
      this.diag(`presence-available failed err=${e.message}`);
    }
  }

  /**
   * Resolves a chat JID to both its PN and LID forms (when a mapping exists).
   */
  resolveTargetJids(chatJid) {
    if (!chatJid || typeof chatJid !== 'string') return [];
    if (chatJid.endsWith('@g.us') || chatJid.endsWith('@newsletter') || chatJid === 'status@broadcast') {
      return [];
    }

    const jids = new Set([chatJid]);

    try {
      const authDir = path.resolve(process.cwd(), 'auth');

      if (chatJid.endsWith('@lid')) {
        const lidNum = chatJid.split('@')[0].split(':')[0];
        const reverseFile = path.join(authDir, `lid-mapping-${lidNum}_reverse.json`);
        if (fs.existsSync(reverseFile)) {
          const pn = JSON.parse(fs.readFileSync(reverseFile, 'utf8').trim());
          if (pn) jids.add(`${pn}@s.whatsapp.net`);
        }
      } else if (chatJid.endsWith('@s.whatsapp.net')) {
        const pnNum = chatJid.split('@')[0].split(':')[0];
        const lidFile = path.join(authDir, `lid-mapping-${pnNum}.json`);
        if (fs.existsSync(lidFile)) {
          const lid = JSON.parse(fs.readFileSync(lidFile, 'utf8').trim());
          if (lid) jids.add(`${lid}@lid`);
        }
      }
    } catch (e) {
      // Ignore resolution errors
    }

    return Array.from(jids);
  }

  isOwnJid(sock, jid) {
    try {
      const targetNum = String(jid || '').split('@')[0].split(':')[0];
      if (!targetNum) return false;
      const ownIds = [sock?.user?.id, sock?.user?.lid].filter(Boolean);
      return ownIds.some((id) => String(id).split('@')[0].split(':')[0] === targetNum);
    } catch (e) {
      return false;
    }
  }

  isEnabled() {
    try {
      const settings = db.getSettings();
      return Boolean(settings?.automation?.autotyping);
    } catch (e) {
      return false;
    }
  }

  /**
   * Builds the final JID list for the current socket. Falls back to the bot's
   * own chat when no other chat has ever been seen, so the loop still emits
   * real presence instead of idling silently.
   */
  collectTargetJids(sock) {
    const jids = new Set();
    for (const chatJid of this._targets) {
      for (const jid of this.resolveTargetJids(chatJid)) {
        if (!this.isOwnJid(sock, jid)) jids.add(jid);
      }
    }

    if (jids.size === 0) {
      const own = sock?.user?.id;
      if (own) jids.add(own.endsWith('@s.whatsapp.net') ? own : `${String(own).split('@')[0].split(':')[0]}@s.whatsapp.net`);
    }

    return Array.from(jids);
  }

  loadTargets() {
    try {
      const settings = db.getSettings();
      const stored = settings?.automation?.autotypingChats;
      if (Array.isArray(stored)) {
        this._targets = new Set(stored.filter(Boolean).slice(-MAX_TARGETS));
      }
    } catch (e) {}
  }

  persistTargets() {
    try {
      db.updateSettings((s) => {
        if (!s.automation) s.automation = {};
        s.automation.autotypingChats = Array.from(this._targets).slice(-MAX_TARGETS);
      });
    } catch (e) {}
  }

  /**
   * Records a private chat so it receives the continuous presence.
   * Groups/newsletters/status are ignored (continuous typing there would spam members).
   */
  noteChatActivity(sock, chatJid) {
    if (!chatJid || typeof chatJid !== 'string') return;
    if (chatJid === 'status@broadcast' || chatJid.endsWith('@g.us') || chatJid.endsWith('@newsletter')) return;
    if (this.isOwnJid(sock, chatJid)) return;
    if (this._targets.has(chatJid)) return;

    this._targets.add(chatJid);
    while (this._targets.size > MAX_TARGETS) {
      const first = this._targets.values().next().value;
      this._targets.delete(first);
    }
    this.persistTargets();
    this.diag(`target added ${chatJid}`);
    if (this._loop) this.tick();
  }

  /**
   * Starts the single background presence loop for a connected socket.
   * Safe to call repeatedly: duplicate calls for the same socket are ignored.
   */
  startBackground(sock) {
    if (!sock) return false;
    if (!this.isEnabled()) return false;
    if (this._loop && this._loop.sock === sock) return true;

    if (this._loop) {
      clearInterval(this._loop.interval);
      this._loop = null;
    }

    this.loadTargets();
    this._tickCount = 0;
    this._ticking = false;
    this._loop = {
      sock,
      interval: setInterval(() => this.tick(), this.refreshIntervalMs),
      startedAt: Date.now()
    };

    this.diag(`background started targets=${this._targets.size}`);
    this.tick();
    return true;
  }

  resumeOnConnect(sock) {
    this.startBackground(sock);
  }

  async tick() {
    const loop = this._loop;
    if (!loop || this._ticking) return;

    const sock = loop.sock;
    if (!this.isEnabled()) {
      this.stopBackground(sock);
      return;
    }
    if (!sock.user) return;

    // AutoRecording takes over the chatstate when enabled; skip typing to
    // avoid alternating composing/recording indicators on the same chats.
    try {
      const autoRecordingService = require('./autoRecordingService');
      if (autoRecordingService.isEnabled()) return;
    } catch (e) {}

    this._ticking = true;
    try {
      this.syncSocket(sock);
      const targets = this.collectTargetJids(sock);

      if (targets.length > 0) {
        await Promise.allSettled(targets.map((jid) => this.ensurePresenceSubscribed(sock, jid)));
        await this.ensureAvailable(sock);
        await Promise.allSettled(
          targets.map((jid) => sock.sendPresenceUpdate('composing', jid))
        );
      }

      this._tickCount++;
      this.diag(`background composing targets=${targets.length} tick=${this._tickCount}`);
    } catch (e) {
      this.diag(`background tick error ${e.message}`);
    } finally {
      this._ticking = false;
    }
  }

  /**
   * Stops the loop and clears all per-socket presence state. Sends one final
   * 'paused' per target so chats do not keep a stale typing indicator.
   */
  stopBackground(sock = null) {
    const loop = this._loop;
    const targetSock = sock || loop?.sock;

    if (loop) {
      clearInterval(loop.interval);
      this._loop = null;
    }
    this._ticking = false;

    if (targetSock && typeof targetSock.sendPresenceUpdate === 'function') {
      for (const jid of this.collectTargetJids(targetSock)) {
        Promise.resolve()
          .then(() => targetSock.sendPresenceUpdate('paused', jid))
          .then(() => this.diag(`paused sent jid=${jid}`))
          .catch((e) => this.diag(`paused failed jid=${jid} err=${e.message}`));
      }
    }

    this._subscribedJids.clear();
    this._pendingSubscribes.clear();
    this._subscribedSocket = null;
    this._lastAvailableAt = 0;
    this.diag('background stopped');
  }

  /**
   * Updates the persisted ON/OFF flag and starts/stops the loop accordingly.
   */
  setEnabled(enabled, sock = null) {
    const state = Boolean(enabled);
    db.updateSettings((s) => {
      if (!s.automation) s.automation = {};
      s.automation.autotyping = state;
    });

    if (state) {
      this.loadTargets();
      if (sock) this.startBackground(sock);
    } else {
      this.stopBackground(sock);
    }

    logger.info(`Auto Typing setting updated: ${state ? 'ENABLED (ON)' : 'DISABLED (OFF)'}`);
    return state;
  }

  /**
   * Connection closed: drop the loop without touching the dead socket.
   */
  handleDisconnect() {
    if (this._loop) {
      clearInterval(this._loop.interval);
      this._loop = null;
    }
    this._ticking = false;
    this._subscribedJids.clear();
    this._pendingSubscribes.clear();
    this._subscribedSocket = null;
    this._lastAvailableAt = 0;
    this.diag('disconnect cleanup');
  }

  getStatus() {
    return {
      enabled: this.isEnabled(),
      running: Boolean(this._loop),
      tickCount: this._tickCount,
      targets: Array.from(this._targets),
      refreshIntervalMs: this.refreshIntervalMs
    };
  }
}

const autoTypingService = new AutoTypingService();
module.exports = autoTypingService;
