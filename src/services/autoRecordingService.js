const db = require('../database/db');
const logger = require('../helpers/logger');
const fs = require('fs');
const path = require('path');

const DIAG_FILE = path.join(process.cwd(), 'temp', 'recording-diag.log');
const MAX_TARGETS = 10;

/**
 * Continuous AutoRecording presence.
 *
 * While enabled, a single refresh loop per connected socket sends real
 * WhatsApp 'recording' chatstates to every known chat every 3.5s. Private
 * chats and groups are supported; status/newsletters are ignored.
 */
class AutoRecordingService {
  constructor() {
    // { sock, interval, startedAt }
    this._loop = null;
    this._ticking = false;
    this._tickCount = 0;

    this._targets = new Set();

    this._subscribedJids = new Set();
    this._pendingSubscribes = new Set();
    this._subscribedSocket = null;

    this._lastAvailableAt = 0;

    // WhatsApp presence expires after roughly 10 seconds
    this.refreshIntervalMs = 3500;
  }

  diag(message) {
    try {
      fs.appendFileSync(DIAG_FILE, `[${new Date().toISOString()}] ${message}\n`);
    } catch (e) {}
  }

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
   * Resolves a chat JID to both its PN and LID forms (private chats only).
   * Groups are sent as-is so members see the recording chatstate.
   */
  resolveTargetJids(chatJid) {
    if (!chatJid || typeof chatJid !== 'string') return [];
    if (chatJid === 'status@broadcast' || chatJid.endsWith('@newsletter')) return [];
    if (chatJid.endsWith('@g.us')) return [chatJid];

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
      return Boolean(settings?.automation?.autorecording);
    } catch (e) {
      return false;
    }
  }

  isRunning() {
    return Boolean(this._loop);
  }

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
      const stored = settings?.automation?.autorecordingChats;
      if (Array.isArray(stored)) {
        this._targets = new Set(stored.filter(Boolean).slice(-MAX_TARGETS));
      }
    } catch (e) {}
  }

  persistTargets() {
    try {
      db.updateSettings((s) => {
        if (!s.automation) s.automation = {};
        s.automation.autorecordingChats = Array.from(this._targets).slice(-MAX_TARGETS);
      });
    } catch (e) {}
  }

  /**
   * Records a chat so it receives the continuous recording presence.
   * Groups are allowed; status/newsletters/own chat are ignored.
   */
  noteChatActivity(sock, chatJid) {
    if (!chatJid || typeof chatJid !== 'string') return;
    if (chatJid === 'status@broadcast' || chatJid.endsWith('@newsletter')) return;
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

    this._ticking = true;
    try {
      this.syncSocket(sock);
      const targets = this.collectTargetJids(sock);

      if (targets.length > 0) {
        await Promise.allSettled(targets.map((jid) => this.ensurePresenceSubscribed(sock, jid)));
        await this.ensureAvailable(sock);
        await Promise.allSettled(
          targets.map((jid) => sock.sendPresenceUpdate('recording', jid))
        );
      }

      this._tickCount++;
      this.diag(`background recording targets=${targets.length} tick=${this._tickCount}`);
    } catch (e) {
      this.diag(`background tick error ${e.message}`);
    } finally {
      this._ticking = false;
    }
  }

  /**
   * Stops the loop and clears per-socket presence state. One final 'paused'
   * per target so chats do not keep a stale recording indicator.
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

  setEnabled(enabled, sock = null) {
    const state = Boolean(enabled);
    db.updateSettings((s) => {
      if (!s.automation) s.automation = {};
      s.automation.autorecording = state;
    });

    if (state) {
      this.loadTargets();
      if (sock) this.startBackground(sock);
    } else {
      this.stopBackground(sock);
    }

    logger.info(`Auto Recording setting updated: ${state ? 'ENABLED (ON)' : 'DISABLED (OFF)'}`);
    return state;
  }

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

const autoRecordingService = new AutoRecordingService();
module.exports = autoRecordingService;
