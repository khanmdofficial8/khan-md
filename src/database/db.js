const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const logger = require('../helpers/logger');

class Database {
  constructor() {
    this.dataDir = config.dataDir;
    this.filePath = path.join(this.dataDir, 'database.json');
    this.backupPath = path.join(this.dataDir, 'database.backup.json');

    this.data = {
      users: {},
      groups: {},
      settings: {
        mode: config.mode || 'public',
        prefix: config.prefix || '.',
        botName: config.botName,
        automation: {
          autoreply: false,
          autoread: false,
          autoreact: false,
          autowelcome: false,
          autostatusview: false,
          autotyping: false,
          autobio: false,
          ghost: {
            hideOnline: false,
            hideSeen: false,
            hideTyping: false,
            hideRecording: false,
            hideView: false
          },
          status: {
            autoView: false,
            autoLike: false,
            autoSave: false,
            autoReply: false,
            reactionEmoji: '❤️',
            replyText: ''
          }
        }
      },
      reminders: [],
      broadcastOptIn: [],
      iptrack: {},
      pairSessions: {},
      pairAttempts: {},
      sessionSettings: {},
      customDomains: {},
      domainConfig: {
        activeDomain: null,
        domains: []
      }
    };

    this.saveTimeout = null;
    this.init();
  }

  init() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }

      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.data = {
          ...this.data,
          ...parsed,
          settings: {
            ...this.data.settings,
            ...(parsed.settings || {}),
            automation: {
              ...this.data.settings.automation,
              ...(parsed.settings?.automation || {}),
              ghost: {
                ...this.data.settings.automation.ghost,
                ...(parsed.settings?.automation?.ghost || {})
              },
              status: {
                ...this.data.settings.automation.status,
                ...(parsed.settings?.automation?.status || {})
              }
            }
          },
          iptrack: { ...(this.data.iptrack || {}), ...(parsed.iptrack || {}) },
          pairSessions: { ...(this.data.pairSessions || {}), ...(parsed.pairSessions || {}) },
          pairAttempts: { ...(this.data.pairAttempts || {}), ...(parsed.pairAttempts || {}) },
          sessionSettings: { ...(this.data.sessionSettings || {}), ...(parsed.sessionSettings || {}) },
          customDomains: { ...(this.data.customDomains || {}), ...(parsed.customDomains || {}) },
          domainConfig: { ...(this.data.domainConfig || {}), ...(parsed.domainConfig || {}) }
        };
        logger.info('Persistent Database loaded successfully.');
      } else {
        this.saveNow();
      }
    } catch (err) {
      logger.error(`Database init failed, loading fallback backup: ${err.message}`);
      if (fs.existsSync(this.backupPath)) {
        try {
          this.data = JSON.parse(fs.readFileSync(this.backupPath, 'utf8'));
        } catch (e) {
          // Keep default memory structure
        }
      }
    }
  }

  save() {
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => this.saveNow(), 1000);
    if (typeof this.saveTimeout.unref === 'function') this.saveTimeout.unref();
  }

  _atomicWrite(targetPath, serialized) {
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, targetPath);
    } catch (renameErr) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch (e) {}
      // Windows AV/open-handle fallback
      fs.writeFileSync(targetPath, serialized, { encoding: 'utf8', mode: 0o600 });
    }
  }

  saveNow() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      const serialized = JSON.stringify(this.data, null, 2);
      this._atomicWrite(this.filePath, serialized);
      this._atomicWrite(this.backupPath, serialized);
    } catch (err) {
      logger.error(`Error saving database: ${err.message}`);
    }
  }

  createBackupSnapshot(label = 'manual') {
    const safeLabel = String(label || 'manual').replace(/[^a-zA-Z0-9_-]/g, '');
    const snapPath = path.join(this.dataDir, `database.${safeLabel}.${Date.now()}.bak.json`);
    const serialized = JSON.stringify(this.data, null, 2);
    this._atomicWrite(snapPath, serialized);
    return snapPath;
  }

  // --- USER OPERATIONS ---
  getUser(userId) {
    const id = (userId || '').replace(/[^0-9]/g, '');
    if (!this.data.users[id]) {
      this.data.users[id] = {
        id,
        xp: 0,
        level: 1,
        balance: 1000,
        bank: 0,
        inventory: [],
        warnings: 0,
        banned: false,
        lastDaily: 0,
        lastWork: 0,
        aiHistory: []
      };
      this.save();
    }
    return this.data.users[id];
  }

  updateUser(userId, updateFn) {
    const user = this.getUser(userId);
    updateFn(user);
    this.save();
    return user;
  }

  // --- GROUP OPERATIONS ---
  getGroup(groupId) {
    const id = groupId;
    if (!this.data.groups[id]) {
      this.data.groups[id] = {
        id,
        antilink: false,
        antispam: false,
        antibadword: false,
        antiflood: false,
        antibot: false,
        welcome: true,
        goodbye: true,
        welcomeMsg: '',
        goodbyeMsg: '',
        warnings: {},
        filterWords: []
      };
      this.save();
    }
    return this.data.groups[id];
  }

  updateGroup(groupId, updateFn) {
    const group = this.getGroup(groupId);
    updateFn(group);
    this.save();
    return group;
  }

  // --- SETTINGS OPERATIONS ---
  getSettings() {
    return this.data.settings;
  }

  updateSettings(updateFn) {
    updateFn(this.data.settings);
    this.save();
    return this.data.settings;
  }

  // --- REMINDERS ---
  addReminder(reminder) {
    this.data.reminders.push(reminder);
    this.save();
  }

  getReminders() {
    return this.data.reminders;
  }

  removeReminder(id) {
    this.data.reminders = this.data.reminders.filter(r => r.id !== id);
    this.save();
  }

  // --- IPTRACK LINK ANALYTICS ---
  getIptrack(id) {
    if (!id || typeof id !== 'string') return null;
    return this.data.iptrack[id] || null;
  }

  saveIptrack(id, linkData) {
    if (!id || !linkData) return null;
    this.data.iptrack[id] = linkData;
    this.save();
    return this.data.iptrack[id];
  }

  deleteIptrack(id) {
    if (!id || !this.data.iptrack[id]) return false;
    delete this.data.iptrack[id];
    this.save();
    return true;
  }

  getAllIptrack(owner = null) {
    const list = Object.values(this.data.iptrack || {});
    if (!owner) return list;
    const cleanOwner = String(owner).replace(/[^0-9]/g, '');
    return list.filter(item => {
      const itemOwner = String(item.ownerNumber || item.owner || '').replace(/[^0-9]/g, '');
      return itemOwner === cleanOwner;
    });
  }

  incrementIptrackPageView(id) {
    const link = this.getIptrack(id);
    if (!link) return null;
    link.visitsCount = (link.visitsCount || 0) + 1;
    this.save();
    return link;
  }

  addIptrackVisit(id, visit) {
    const link = this.getIptrack(id);
    if (!link) return null;
    link.visitsCount = (link.visitsCount || 0) + 1;
    link.consentsCount = (link.consentsCount || 0) + 1;
    if (!Array.isArray(link.visits)) {
      link.visits = [];
    }
    // Limit to 100 recent visits to prevent unbounded file size
    link.visits.unshift(visit);
    if (link.visits.length > 100) {
      link.visits = link.visits.slice(0, 100);
    }
    this.save();
    return link;
  }

  recordIptrackDecline(id) {
    const link = this.getIptrack(id);
    if (!link) return null;
    link.visitsCount = (link.visitsCount || 0) + 1;
    link.declinesCount = (link.declinesCount || 0) + 1;
    this.save();
    return link;
  }

  // --- CUSTOM DOMAIN & ALIAS MANAGEMENT ---
  getCustomDomain(alias) {
    if (!alias || typeof alias !== 'string') return null;
    const key = alias.toLowerCase().trim();
    return this.data.customDomains[key] || null;
  }

  getCustomDomainByHost(hostname) {
    if (!hostname || typeof hostname !== 'string') return null;
    const cleanHost = hostname.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const list = Object.values(this.data.customDomains || {});
    // Direct match on bound customDomain
    const directMatch = list.find(item => item.customDomain && item.customDomain.toLowerCase() === cleanHost);
    if (directMatch) return directMatch;
    // Subdomain match (e.g. "shanks.moazzam.dev" matches alias "shanks")
    if (cleanHost.includes('.')) {
      const sub = cleanHost.split('.')[0];
      const subMatch = list.find(item => item.alias && item.alias.toLowerCase() === sub);
      if (subMatch) return subMatch;
    }
    return null;
  }

  saveCustomDomain(alias, domainData) {
    if (!alias || !domainData) return null;
    const key = alias.toLowerCase().trim();
    this.data.customDomains[key] = {
      ...domainData,
      alias: key,
      updatedAt: Date.now()
    };
    this.save();
    return this.data.customDomains[key];
  }

  deleteCustomDomain(alias) {
    if (!alias) return false;
    const key = alias.toLowerCase().trim();
    if (!this.data.customDomains[key]) return false;
    delete this.data.customDomains[key];
    this.save();
    return true;
  }

  getAllCustomDomains(owner = null) {
    const list = Object.values(this.data.customDomains || {});
    if (!owner) return list;
    const cleanOwner = String(owner).replace(/[^0-9]/g, '');
    return list.filter(item => {
      const itemOwner = String(item.ownerNumber || item.owner || '').replace(/[^0-9]/g, '');
      return !cleanOwner || itemOwner === cleanOwner;
    });
  }

  incrementCustomDomainVisits(alias) {
    const item = this.getCustomDomain(alias);
    if (!item) return null;
    item.visitsCount = (item.visitsCount || 0) + 1;
    item.lastVisitedAt = Date.now();
    this.save();
    return item;
  }

  getDomainConfig() {
    return this.data.domainConfig || { activeDomain: null, domains: [] };
  }

  setDomainConfig(cfg) {
    this.data.domainConfig = {
      ...(this.data.domainConfig || {}),
      ...(cfg || {})
    };
    this.save();
    return this.data.domainConfig;
  }

  addConfiguredDomain(domain) {
    if (!domain || typeof domain !== 'string') return false;
    const clean = domain.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (!this.data.domainConfig.domains) {
      this.data.domainConfig.domains = [];
    }
    if (!this.data.domainConfig.domains.includes(clean)) {
      this.data.domainConfig.domains.push(clean);
    }
    if (!this.data.domainConfig.activeDomain) {
      this.data.domainConfig.activeDomain = clean;
    }
    this.save();
    return true;
  }

  // --- HOSTED SITES OPERATIONS ---
  getHostedSite(siteId) {
    if (!siteId) return null;
    const key = String(siteId).toLowerCase().trim();
    if (!this.data.hostedSites) this.data.hostedSites = {};
    return this.data.hostedSites[key] || null;
  }

  getHostedSiteByOwner(ownerId) {
    if (!ownerId) return null;
    const cleanOwner = String(ownerId).replace(/[^0-9]/g, '');
    if (!this.data.hostedSites) this.data.hostedSites = {};
    const sites = Object.values(this.data.hostedSites);
    return sites.find(s => String(s.ownerId).replace(/[^0-9]/g, '') === cleanOwner) || null;
  }

  saveHostedSite(siteId, siteData) {
    if (!siteId || !siteData) return null;
    const key = String(siteId).toLowerCase().trim();
    if (!this.data.hostedSites) this.data.hostedSites = {};
    this.data.hostedSites[key] = {
      ...siteData,
      siteId: key,
      updatedAt: Date.now()
    };
    this.save();
    return this.data.hostedSites[key];
  }

  deleteHostedSite(siteId, ownerId = null) {
    if (!siteId) return false;
    const key = String(siteId).toLowerCase().trim();
    if (!this.data.hostedSites || !this.data.hostedSites[key]) return false;
    delete this.data.hostedSites[key];
    this.save();
    return true;
  }

  getAllHostedSites() {
    if (!this.data.hostedSites) this.data.hostedSites = {};
    return Object.values(this.data.hostedSites);
  }

  // --- MULTI-USER PAIRING SESSIONS (metadata only, never credentials) ---
  getPairSession(id) {
    if (!id) return null;
    if (!this.data.pairSessions) this.data.pairSessions = {};
    return this.data.pairSessions[id] || null;
  }

  getAllPairSessions() {
    if (!this.data.pairSessions) this.data.pairSessions = {};
    return Object.values(this.data.pairSessions);
  }

  getPairSessionByOwner(ownerNumber) {
    const clean = String(ownerNumber || '').replace(/[^0-9]/g, '');
    if (!clean) return null;
    const matches = this.getAllPairSessions()
      .filter(s => String(s.ownerNumber || '').replace(/[^0-9]/g, '') === clean)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return matches[0] || null;
  }

  getPairSessionByPhone(phoneNumber) {
    const clean = String(phoneNumber || '').replace(/[^0-9]/g, '');
    if (!clean) return null;
    const matches = this.getAllPairSessions()
      .filter(s => String(s.phoneNumber || '').replace(/[^0-9]/g, '') === clean)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return matches[0] || null;
  }

  savePairSession(id, data) {
    if (!id || !data) return null;
    if (!this.data.pairSessions) this.data.pairSessions = {};
    this.data.pairSessions[id] = {
      ...(this.data.pairSessions[id] || {}),
      ...data,
      id,
      updatedAt: Date.now()
    };
    this.save();
    return this.data.pairSessions[id];
  }

  deletePairSession(id) {
    if (!id || !this.data.pairSessions || !this.data.pairSessions[id]) return false;
    delete this.data.pairSessions[id];
    if (this.data.sessionSettings && this.data.sessionSettings[id]) {
      delete this.data.sessionSettings[id];
    }
    this.save();
    return true;
  }

  getPairSessionByTokenHash(tokenHash) {
    if (!tokenHash || !this.data.pairSessions) return null;
    return Object.values(this.data.pairSessions).find((s) => s && s.webTokenHash === tokenHash) || null;
  }

  // --- PER-SESSION ISOLATED SETTINGS ---
  getSessionSettings(sessionId) {
    if (!sessionId) return { mode: this.data.settings?.mode || 'public', prefix: this.data.settings?.prefix || '.' };
    if (!this.data.sessionSettings) this.data.sessionSettings = {};
    if (!this.data.sessionSettings[sessionId]) {
      this.data.sessionSettings[sessionId] = {
        mode: 'public',
        prefix: this.data.settings?.prefix || config.prefix || '.'
      };
    }
    return this.data.sessionSettings[sessionId];
  }

  updateSessionSettings(sessionId, updateFn) {
    if (!sessionId) return null;
    const current = this.getSessionSettings(sessionId);
    updateFn(current);
    this.save();
    return current;
  }

  // --- PAIRING RATE LIMITS (per owner number, survives restarts) ---
  getPairAttemptAt(ownerNumber) {
    const clean = String(ownerNumber || '').replace(/[^0-9]/g, '');
    if (!clean || !this.data.pairAttempts) return 0;
    return this.data.pairAttempts[clean] || 0;
  }

  setPairAttemptAt(ownerNumber, timestamp = Date.now()) {
    const clean = String(ownerNumber || '').replace(/[^0-9]/g, '');
    if (!clean) return;
    if (!this.data.pairAttempts) this.data.pairAttempts = {};
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [key, ts] of Object.entries(this.data.pairAttempts)) {
      if (!ts || ts < cutoff) delete this.data.pairAttempts[key];
    }
    this.data.pairAttempts[clean] = timestamp;
    this.save();
  }
}

const db = new Database();
module.exports = db;
