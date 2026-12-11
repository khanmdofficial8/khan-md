/**
 * KHAN MD - Shared Media Helpers
 * Message unwrapping, quoted-message extraction and media download for utility commands.
 */

const { downloadMediaMessage } = require('@whiskeysockets/baileys');

const WRAPPERS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'ephemeralMessage',
  'documentWithCaptionMessage'
];

const MEDIA_TYPES = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document'
};

const MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'application/pdf': 'pdf'
};

function unwrap(message) {
  let inner = message;
  let wrappedViewOnce = false;
  for (let i = 0; i < 6 && inner && typeof inner === 'object'; i++) {
    let next = null;
    for (const key of WRAPPERS) {
      if (inner[key] && inner[key].message) {
        if (key.startsWith('viewOnce')) wrappedViewOnce = true;
        next = inner[key].message;
        break;
      }
    }
    if (!next) break;
    inner = next;
  }
  return { inner: inner || {}, wrappedViewOnce };
}

function getContextInfo(message) {
  const { inner } = unwrap(message);
  for (const key of Object.keys(MEDIA_TYPES).concat(['extendedTextMessage'])) {
    if (inner[key] && inner[key].contextInfo) return inner[key].contextInfo;
  }
  return null;
}

function getQuoted(rawMessage) {
  const ctx = getContextInfo(rawMessage && rawMessage.message);
  if (!ctx || !ctx.quotedMessage || !ctx.stanzaId) return null;
  return {
    message: ctx.quotedMessage,
    stanzaId: ctx.stanzaId,
    participant: ctx.participant || null,
    mentionedJid: ctx.mentionedJid || []
  };
}

function describeMessage(message) {
  const { inner, wrappedViewOnce } = unwrap(message);
  const mediaKeyName = Object.keys(MEDIA_TYPES).find((k) => inner[k]);
  const media = mediaKeyName ? inner[mediaKeyName] : null;
  const text = inner.conversation
    || inner.extendedTextMessage?.text
    || media?.caption
    || '';
  const type = mediaKeyName
    ? MEDIA_TYPES[mediaKeyName]
    : (text ? 'text' : 'other');

  return {
    type,
    mediaKeyName: mediaKeyName || null,
    text: text || null,
    mimetype: media?.mimetype || null,
    fileLength: media?.fileLength ? Number(media.fileLength) : null,
    seconds: media?.seconds || null,
    isViewOnce: Boolean(wrappedViewOnce || media?.viewOnce)
  };
}

/**
 * Downloads media from a message-like object ({ key, message }).
 * The message is unwrapped so view-once/ephemeral wrappers still resolve.
 */
async function downloadMessage(sock, { key, message }) {
  const { inner } = unwrap(message);
  const fake = {
    key,
    message: inner,
    messageTimestamp: Math.floor(Date.now() / 1000)
  };
  return downloadMediaMessage(fake, 'buffer', {}, {
    reuploadRequest: sock && typeof sock.updateMediaMessage === 'function'
      ? sock.updateMediaMessage.bind(sock)
      : undefined
  });
}

const mimeExtension = (mimetype) => {
  if (!mimetype) return null;
  const clean = String(mimetype).split(';')[0].trim().toLowerCase();
  if (MIME_EXT[clean]) return MIME_EXT[clean];
  const sub = clean.split('/')[1];
  return sub ? sub.replace(/[^a-z0-9]/g, '') : null;
};

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
};

module.exports = {
  unwrap,
  getContextInfo,
  getQuoted,
  describeMessage,
  downloadMessage,
  mimeExtension,
  formatBytes
};
