const fs = require('fs');
const path = require('path');
const config = require('../config/config');

/**
 * Extracts raw phone digits from a WhatsApp JID
 * e.g. "923001234567:1@s.whatsapp.net" -> "923001234567"
 */
const getCleanNumber = (jid = '') => {
  if (!jid) return '';
  return jid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
};

/**
 * Resolves all known ID variants (Phone Number digits and LID digits) for a given JID or user
 */
const resolveAllKnownIdentifiers = (jid = '', sock = null, customAuthDir = null) => {
  const ids = new Set();
  const rawClean = getCleanNumber(jid);
  if (rawClean) ids.add(rawClean);

  // If sock is provided, check if jid matches the bot itself
  if (sock?.user) {
    const botPn = getCleanNumber(sock.user.id);
    const botLid = getCleanNumber(sock.user.lid);
    if ((botPn && rawClean === botPn) || (botLid && rawClean === botLid)) {
      if (botPn) ids.add(botPn);
      if (botLid) ids.add(botLid);
    }
  }

  // Check session-specific or primary auth/ directory for LID mappings
  try {
    const authDir = customAuthDir || sock?.__authDir || path.resolve(process.cwd(), 'auth');
    if (fs.existsSync(authDir) && rawClean) {
      const lidFile = path.join(authDir, `lid-mapping-${rawClean}.json`);
      if (fs.existsSync(lidFile)) {
        const mapped = JSON.parse(fs.readFileSync(lidFile, 'utf8'));
        if (mapped) ids.add(String(mapped).replace(/[^0-9]/g, ''));
      }
      const revFile = path.join(authDir, `lid-mapping-${rawClean}_reverse.json`);
      if (fs.existsSync(revFile)) {
        const mapped = JSON.parse(fs.readFileSync(revFile, 'utf8'));
        if (mapped) ids.add(String(mapped).replace(/[^0-9]/g, ''));
      }
    }
  } catch (e) {}

  return Array.from(ids);
};

/**
 * Checks if a given JID belongs to the bot owner or the bot itself
 */
const isOwner = (senderJid = '', cfg = config, botJid = '') => {
  const senderNumber = getCleanNumber(senderJid);
  if (!senderNumber) return false;

  // Bot account itself is always owner
  if (botJid) {
    const botNumber = getCleanNumber(botJid);
    if (botNumber && senderNumber === botNumber) return true;
  }

  return cfg.ownerNumbers.includes(senderNumber);
};

/**
 * Checks if a JID is a WhatsApp Group
 */
const isGroup = (jid = '') => {
  return typeof jid === 'string' && jid.endsWith('@g.us');
};

/**
 * Filters group participants to find admin JIDs
 */
const getGroupAdmins = (participants = []) => {
  const admins = [];
  for (const p of participants) {
    if (p.admin === 'admin' || p.admin === 'superadmin') {
      admins.push(p.id);
    }
  }
  return admins;
};

/**
 * Checks if sender is a group admin (matches both phone numbers and LIDs)
 */
const isGroupAdmin = (participants = [], senderJid = '', customAuthDir = null) => {
  const admins = getGroupAdmins(participants);
  const senderIds = new Set(resolveAllKnownIdentifiers(senderJid, null, customAuthDir));

  for (const adminJid of admins) {
    const adminIds = resolveAllKnownIdentifiers(adminJid, null, customAuthDir);
    for (const aId of adminIds) {
      if (senderIds.has(aId)) return true;
    }
  }
  return false;
};

/**
 * Checks if the bot is an admin in the group (matches both phone numbers and LIDs)
 */
const isBotAdmin = (participants = [], botJid = '', sock = null, customAuthDir = null) => {
  const admins = getGroupAdmins(participants);
  const botIds = new Set(resolveAllKnownIdentifiers(botJid, sock, customAuthDir));

  // If sock?.user exists, guarantee both bot user id and lid are checked
  if (sock?.user) {
    const uId = getCleanNumber(sock.user.id);
    const uLid = getCleanNumber(sock.user.lid);
    if (uId) botIds.add(uId);
    if (uLid) botIds.add(uLid);
  }

  for (const adminJid of admins) {
    const adminIds = resolveAllKnownIdentifiers(adminJid, sock, customAuthDir);
    for (const aId of adminIds) {
      if (botIds.has(aId)) return true;
    }
  }
  return false;
};

/**
 * Validates whether the user is allowed to execute the given plugin command
 */
const validatePermissions = ({
  plugin,
  senderJid,
  chatJid,
  isGroupChat,
  isSenderOwner,
  isSenderAdmin,
  isBotAdminUser,
  botMode = config.mode
}) => {
  // If bot is in private mode, ignore non-owner commands
  if (botMode === 'private' && !isSenderOwner) {
    return {
      allowed: false,
      reason: 'private_mode',
      silent: true // Do not spam users in private mode
    };
  }

  // Owner only check
  if (plugin.permission === 'owner' && !isSenderOwner) {
    return {
      allowed: false,
      reason: 'owner_only',
      message: 'Owner'
    };
  }

  // Group only check
  if (plugin.isGroupOnly && !isGroupChat) {
    return {
      allowed: false,
      reason: 'group_only',
      message: 'This command can only be used in WhatsApp groups.'
    };
  }

  // Private chat only check
  if (plugin.isPrivateOnly && isGroupChat) {
    return {
      allowed: false,
      reason: 'private_only',
      message: 'This command can only be used in private chat.'
    };
  }

  // Admin only check (owners also bypass admin check)
  if (plugin.permission === 'admin' && !isSenderAdmin && !isSenderOwner) {
    return {
      allowed: false,
      reason: 'admin_only',
      message: 'Group Administrators'
    };
  }

  // Bot admin requirement check
  if (plugin.permission === 'botAdmin' && !isBotAdminUser) {
    return {
      allowed: false,
      reason: 'bot_admin_needed',
      message: 'Bot must be an Admin to perform this action.'
    };
  }

  return { allowed: true };
};

module.exports = {
  getCleanNumber,
  resolveAllKnownIdentifiers,
  isOwner,
  isGroup,
  getGroupAdmins,
  isGroupAdmin,
  isBotAdmin,
  validatePermissions
};
