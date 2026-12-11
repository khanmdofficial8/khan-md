/**
 * Shared helpers for the multi-user pairing commands (.pair / .dispair).
 */

const normalizePhone = (input) => {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) {
    return { ok: false, error: 'Please send your WhatsApp number with country code, e.g. 923XXXXXXXXX.' };
  }
  if (!/^[+\d\s().\-]+$/.test(raw)) {
    return { ok: false, error: 'Use digits only (country code included), e.g. 923XXXXXXXXX — no letters or symbols.' };
  }

  let digits = raw.replace(/[^0-9]/g, '');
  // International prefix 00 is equivalent to +, keep the country code only.
  if (digits.startsWith('00')) digits = digits.slice(2);

  if (!digits) {
    return { ok: false, error: 'No digits found. Send your number with country code, e.g. 923XXXXXXXXX.' };
  }
  if (digits.startsWith('0')) {
    return { ok: false, error: 'Drop the leading 0 and include the country code (e.g. 923XXXXXXXXX instead of 03XXXXXXXXX).' };
  }
  if (digits.length < 10 || digits.length > 15) {
    return { ok: false, error: 'Invalid length. Include the country code; a WhatsApp number has 10–15 digits.' };
  }
  return { ok: true, number: digits };
};

const formatPairingCode = (code) => {
  const value = String(code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!value) return '';
  const groups = value.match(/.{1,4}/g) || [];
  return groups.join('-');
};

const maskNumber = (number) => {
  const s = String(number || '').replace(/[^0-9]/g, '');
  if (!s) return '';
  if (s.length <= 6) return `${s.slice(0, 2)}***`;
  return `+${s.slice(0, Math.min(4, s.length - 3))}***${s.slice(-2)}`;
};

// A private chat is anything that is not a group and not a status broadcast.
const isPrivateChatJid = (jid) => {
  if (!jid || typeof jid !== 'string') return false;
  if (jid === 'status@broadcast') return false;
  if (jid.endsWith('@g.us')) return false;
  if (jid.endsWith('@newsletter')) return false;
  return true;
};

module.exports = { normalizePhone, formatPairingCode, maskNumber, isPrivateChatJid };
