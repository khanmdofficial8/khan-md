const fs = require('fs');
const path = require('path');
const {
  downloadContentFromMessage,
  downloadMediaMessage,
  normalizeMessageContent
} = require('@whiskeysockets/baileys');
const logger = require('../../helpers/logger');

// Real-runtime evidence capture. Behaviour stays unchanged; every decision point
// of a real view-once flow is appended here so failures can be diagnosed from
// actual WhatsApp traffic instead of synthetic fixtures.
const DIAG_PATH = path.join(__dirname, '..', '..', '..', 'temp', 'vv-diag.log');
const DIAG_MAX_BYTES = 2 * 1024 * 1024;

function diag(event, data = {}) {
  try {
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + '\n';
    const dir = path.dirname(DIAG_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    try {
      if (fs.statSync(DIAG_PATH).size > DIAG_MAX_BYTES) fs.writeFileSync(DIAG_PATH, '');
    } catch (e) {}
    fs.appendFileSync(DIAG_PATH, line);
  } catch (e) {}
}

const maskJid = (jid) => {
  if (!jid) return jid;
  const [user, server] = String(jid).split('@');
  const masked = user.length > 6 ? `${user.slice(0, 4)}***${user.slice(-2)}` : user;
  return server ? `${masked}@${server}` : masked;
};

const byteLen = (b) => (b && typeof b.length === 'number' ? b.length : 0);

function summarizeMedia(media) {
  if (!media) return null;
  return {
    mimetype: media.mimetype || null,
    viewOnce: media.viewOnce === true,
    mediaKeyLen: byteLen(media.mediaKey),
    directPath: Boolean(media.directPath),
    url: Boolean(media.url),
    fileSha256Len: byteLen(media.fileSha256),
    fileEncSha256Len: byteLen(media.fileEncSha256),
    fileLength: media.fileLength != null ? String(media.fileLength) : null,
    ptt: Boolean(media.ptt),
    hasCaption: Boolean(media.caption)
  };
}

const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'ephemeralMessage', 'documentWithCaptionMessage'];

function summarizeMessage(msg) {
  if (!msg || typeof msg !== 'object') return { empty: true };
  const chain = [];
  let cur = msg;
  for (let i = 0; i < 8 && cur && typeof cur === 'object'; i++) {
    const wrapper = WRAPPERS.find((w) => cur[w]?.message);
    if (!wrapper) break;
    chain.push(wrapper);
    cur = cur[wrapper].message;
  }
  const type = getMediaType(cur);
  const info = {
    chain,
    topKeys: Object.keys(msg).slice(0, 8),
    mediaType: type,
    media: type ? summarizeMedia(cur[type]) : null
  };
  const ctx = cur?.extendedTextMessage?.contextInfo || cur?.imageMessage?.contextInfo ||
    cur?.videoMessage?.contextInfo || cur?.audioMessage?.contextInfo;
  if (ctx?.quotedMessage) {
    info.quoted = summarizeMessage(ctx.quotedMessage);
    info.stanzaId = ctx.stanzaId || null;
  }
  return info;
}

// A view-once arrival must stay recoverable across socket reconnects and bot
// restarts' worth of drops, so the cache lives on globalThis (also survives
// plugin hot-reload). Only listener attachment is tracked per socket.
const STATE = Symbol.for('khanmd.vv.state');
const SHARED_STATE = globalThis[STATE] || (globalThis[STATE] = { cache: new Map(), pending: new Map() });
const LISTENERS_KEY = Symbol.for('khanmd.vv.listeners');
const LISTENING_SOCKETS = globalThis[LISTENERS_KEY] || (globalThis[LISTENERS_KEY] = new WeakSet());

const MAX_CACHE_ENTRIES = 300;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_WAIT_MS = 10000;
const MEDIA_RETRY_MS = 10000;
const CACHE_FILE = path.join(__dirname, '..', '..', '..', 'temp', 'vv-cache.json');
const IS_TEST_RUN = /testVV/.test(process.argv[1] || '');
const MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage'];

/**
 * Unwraps nested WhatsApp message wrappers (supports latest Baileys v7)
 */
function unwrapContent(msg) {
  if (!msg || typeof msg !== 'object') return { inner: {}, isWrappedViewOnce: false };

  let current = msg;
  let isWrappedViewOnce = false;

  for (let i = 0; i < 6; i++) {
    if (current.viewOnceMessage?.message) {
      current = current.viewOnceMessage.message;
      isWrappedViewOnce = true;
    } else if (current.viewOnceMessageV2?.message) {
      current = current.viewOnceMessageV2.message;
      isWrappedViewOnce = true;
    } else if (current.viewOnceMessageV2Extension?.message) {
      current = current.viewOnceMessageV2Extension.message;
      isWrappedViewOnce = true;
    } else if (current.ephemeralMessage?.message) {
      current = current.ephemeralMessage.message;
    } else if (current.documentWithCaptionMessage?.message) {
      current = current.documentWithCaptionMessage.message;
    } else {
      break;
    }
  }

  try {
    if (typeof normalizeMessageContent === 'function') {
      const normalized = normalizeMessageContent(current);
      if (normalized && typeof normalized === 'object') {
        current = normalized;
      }
    }
  } catch (e) {}

  return { inner: current, isWrappedViewOnce };
}

function getMediaType(content) {
  if (!content) return null;
  for (const type of MEDIA_TYPES) {
    if (content[type]) return type;
  }
  return null;
}

// WhatsApp now sends quoted view-once messages with an empty mediaKey, so treat
// a zero-length key the same as a missing one ("cannot derive from empty media key").
const hasMediaKey = (media) => Boolean(media && media.mediaKey && media.mediaKey.length > 0);
const hasLocation = (media) => Boolean(media && (media.directPath || media.url));
const canDownload = (media) => hasMediaKey(media) && hasLocation(media);

function getState(sock) {
  // The cache/pending maps are intentionally shared across sockets: a message
  // cached before a reconnect must still be recoverable after it.
  if (sock && !sock[STATE]) sock[STATE] = SHARED_STATE;
  return SHARED_STATE;
}

function pruneCache(state) {
  const now = Date.now();
  for (const [id, entry] of state.cache) {
    if (now - entry.timestamp > CACHE_TTL_MS) state.cache.delete(id);
  }
  while (state.cache.size > MAX_CACHE_ENTRIES) {
    state.cache.delete(state.cache.keys().next().value);
  }
}

// The cache must outlive process restarts too, so entries are mirrored to disk.
// Media structs carry Buffers/Uint8Arrays that JSON cannot represent.
const cacheReplacer = (key, value) => {
  if (value && value.type === 'Buffer' && Array.isArray(value.data)) {
    return { __buf: Buffer.from(value.data).toString('base64') };
  }
  if (Buffer.isBuffer(value)) return { __buf: value.toString('base64') };
  if (value instanceof Uint8Array) return { __buf: Buffer.from(value).toString('base64') };
  return value;
};
const cacheReviver = (key, value) => (value && typeof value === 'object' && typeof value.__buf === 'string'
  ? Buffer.from(value.__buf, 'base64')
  : value);

let cacheSaveTimer = null;

function persistCache(state) {
  if (IS_TEST_RUN || cacheSaveTimer) return;
  cacheSaveTimer = setTimeout(() => {
    cacheSaveTimer = null;
    try {
      const dir = path.dirname(CACHE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const entries = Array.from(state.cache.values());
      fs.writeFileSync(CACHE_FILE, JSON.stringify(entries, cacheReplacer));
    } catch (e) {
      diag('cache-save-error', { error: e.message });
    }
  }, 1000);
  if (cacheSaveTimer.unref) cacheSaveTimer.unref();
}

(function loadCacheFromDisk() {
  if (IS_TEST_RUN) return;
  try {
    if (!fs.existsSync(CACHE_FILE)) return;
    const entries = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'), cacheReviver);
    if (!Array.isArray(entries)) return;
    const now = Date.now();
    for (const entry of entries) {
      if (!entry?.key?.id || now - entry.timestamp > CACHE_TTL_MS) continue;
      SHARED_STATE.cache.set(entry.key.id, entry);
    }
    pruneCache(SHARED_STATE);
    if (SHARED_STATE.cache.size) diag('cache-loaded-from-disk', { entries: SHARED_STATE.cache.size });
  } catch (e) {
    diag('cache-load-error', { error: e.message });
  }
})();

/**
 * Keeps a copy of every view-once message that actually arrived with usable media.
 * The quoted copy WhatsApp sends with a reply no longer contains the media keys, so
 * this cache is the fastest way to recover the original.
 */
function cacheViewOnce(state, rawMessage) {
  if (!state || !rawMessage?.message || !rawMessage.key?.id) return null;

  const { inner, isWrappedViewOnce } = unwrapContent(rawMessage.message);
  const vType = getMediaType(inner);
  const media = vType ? inner[vType] : null;
  if (!media) return null;

  const isViewOnce = Boolean(isWrappedViewOnce || media.viewOnce === true || rawMessage.key?.isViewOnce);
  if (!isViewOnce) return null;
  if (!hasMediaKey(media)) {
    logger.warn(`[VV] View-once ${vType} arrived without mediaKey, cannot cache id=${rawMessage.key.id}`);
    return null;
  }

  const entry = {
    key: rawMessage.key,
    message: rawMessage.message,
    media,
    vType,
    timestamp: Date.now()
  };

  state.cache.set(rawMessage.key.id, entry);
  pruneCache(state);
  persistCache(state);

  const resolver = state.pending.get(rawMessage.key.id);
  if (resolver) {
    state.pending.delete(rawMessage.key.id);
    resolver(entry);
  }

  return entry;
}

function ensureCacheListener(sock) {
  const state = getState(sock);
  if (!sock || !sock.ev || typeof sock.ev.on !== 'function') return state;
  if (LISTENING_SOCKETS.has(sock)) return state;

  LISTENING_SOCKETS.add(sock);
  diag('socket-attached', {
    user: maskJid(sock.user?.id),
    platformEnv: process.env.WA_PLATFORM || null,
    cacheSize: state.cache.size,
    upsertTypeLogged: true
  });
  sock.ev.on('messages.upsert', (update) => {
    try {
      for (const message of update?.messages || []) {
        if (!message?.message && message?.key?.isViewOnce) {
          logger.warn(`[VV] View-once stub received without content (WhatsApp withheld media) id=${message.key.id}`);
          diag('upsert-stub-no-content', {
            id: message.key.id,
            fromMe: Boolean(message.key.fromMe),
            jid: maskJid(message.key.remoteJid),
            stubType: message.messageStubType ?? null,
            upsertType: update?.type || null
          });
          continue;
        }

        const { inner, isWrappedViewOnce } = unwrapContent(message?.message || {});
        const innerType = getMediaType(inner);
        const looksViewOnce = Boolean(
          isWrappedViewOnce ||
          message?.key?.isViewOnce ||
          (innerType && inner[innerType]?.viewOnce === true)
        );
        if (looksViewOnce) {
          const media = innerType ? inner[innerType] : null;
          diag('upsert-viewonce', {
            id: message?.key?.id,
            fromMe: Boolean(message?.key?.fromMe),
            jid: maskJid(message?.key?.remoteJid),
            keyIsViewOnce: Boolean(message?.key?.isViewOnce),
            upsertType: update?.type || null,
            content: summarizeMessage(message?.message || {})
          });
          // Keep the raw media key length visible even when cacheViewOnce refuses.
          if (media && !hasMediaKey(media)) {
            diag('upsert-viewonce-no-key', {
              id: message?.key?.id,
              mediaKeyLen: byteLen(media.mediaKey),
              directPath: Boolean(media.directPath),
              url: Boolean(media.url)
            });
          }
        }
        cacheViewOnce(state, message);
      }
    } catch (err) {
      logger.debug(`[VV] Cache listener skipped a message: ${err.message}`);
    }
  });

  return state;
}

// Attach the cache listener as soon as a socket exists, so view-once media received
// before the first `.vv` is still recoverable later. This also re-attaches after a
// reconnect (which creates a brand new socket object).
const AUTO_ATTACH_GUARD = Symbol.for('khanmd.vv.autoAttach');

function attachToActiveSocket() {
  try {
    const connection = require('../../core/connection');
    const sock = typeof connection.getSocket === 'function' ? connection.getSocket() : null;
    if (sock) {
      ensureCacheListener(sock);
      return true;
    }
  } catch (e) {
    // Connection module not ready yet; the interval will retry.
  }
  return false;
}

function scheduleAutoAttach() {
  if (globalThis[AUTO_ATTACH_GUARD]) return;
  globalThis[AUTO_ATTACH_GUARD] = true;

  if (attachToActiveSocket()) return;

  // Attach quickly after boot/reconnect so view-once arrivals are not missed
  // in the gap before the first .vv invocation.
  const timer = setInterval(attachToActiveSocket, 2000);
  if (typeof timer.unref === 'function') timer.unref();
}

scheduleAutoAttach();

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label || 'Operation timed out')), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Asks the sender's device to re-send the original message (the same mechanism
 * WhatsApp Web itself uses for unavailable messages). The resend arrives as a new
 * messages.upsert and is picked up by the cache listener.
 */
async function recoverFromServer(sock, state, key) {
  if (!sock || !state || !key?.id) return null;

  const cached = state.cache.get(key.id);
  if (cached) return cached;

  if (typeof sock.requestPlaceholderResend !== 'function') {
    diag('resend-unavailable', { id: key.id });
    return null;
  }

  let resolvePending;
  const pending = new Promise((resolve) => {
    resolvePending = resolve;
  });
  state.pending.set(key.id, resolvePending);

  try {
    const requestId = await sock.requestPlaceholderResend(key);
    logger.info(`[VV] Requested view-once resend (request=${requestId || 'sent'}) for ${key.id}`);
    diag('resend-requested', { id: key.id, requestId: requestId || 'sent' });
  } catch (err) {
    logger.warn(`[VV] Placeholder resend request failed: ${err.message}`);
    diag('resend-request-error', { id: key.id, error: err.message, stack: String(err.stack || '').slice(0, 1500) });
  }

  const entry = await withTimeout(pending, RESEND_WAIT_MS, 'View-once resend timed out').catch(() => null);

  if (state.pending.get(key.id) === resolvePending) {
    state.pending.delete(key.id);
  }

  const recovered = entry || state.cache.get(key.id) || null;
  diag('resend-result', { id: key.id, recovered: Boolean(recovered) });
  return recovered;
}

function buildMediaMessage(key, media, vType) {
  return { key, message: { [vType]: media } };
}

async function downloadViewOnce(sock, resolved, customDownloader, mediaType) {
  const { media, vType, message, messageKey } = resolved;

  if (customDownloader) {
    const result = await customDownloader(media, mediaType);
    // Custom downloaders may return a stream, a Buffer, or a Uint8Array.
    if (Buffer.isBuffer(result)) return result;
    if (result instanceof Uint8Array) return Buffer.from(result);
    return await streamToBuffer(result);
  }

  // Newer WhatsApp messages can arrive with a mediaKey but without url/directPath.
  // updateMediaMessage asks the sender's device to re-upload and fills the media
  // object in place (media.url / media.directPath), so the download below uses it.
  let refreshed = false;
  const canRefresh = hasMediaKey(media) && typeof sock.updateMediaMessage === 'function' && Boolean(messageKey?.id);

  if (canRefresh && !hasLocation(media)) {
    diag('refresh-start', { mediaType, hadUrl: Boolean(media.url), hadDirectPath: Boolean(media.directPath) });
    try {
      await withTimeout(
        sock.updateMediaMessage(buildMediaMessage(messageKey, media, vType)),
        MEDIA_RETRY_MS,
        'Media URL refresh timed out'
      );
      refreshed = true;
      diag('refresh-ok', { mediaType, urlNow: Boolean(media.url), directPathNow: Boolean(media.directPath) });
    } catch (err) {
      logger.warn(`[VV] Media URL refresh failed: ${err.message}`);
      diag('refresh-error', {
        mediaType,
        error: err.message,
        stack: String(err.stack || '').slice(0, 1500),
        urlNow: Boolean(media.url),
        directPathNow: Boolean(media.directPath)
      });
    }
  }

  try {
    return await streamToBuffer(await downloadContentFromMessage(media, mediaType));
  } catch (primaryErr) {
    logger.warn(`[VV] downloadContentFromMessage failed (${primaryErr.message}), trying media retry...`);
    diag('download-primary-error', {
      mediaType,
      error: primaryErr.message,
      stack: String(primaryErr.stack || '').slice(0, 1500),
      media: summarizeMedia(media)
    });

    if (canRefresh && !refreshed) {
      try {
        await withTimeout(
          sock.updateMediaMessage(buildMediaMessage(messageKey, media, vType)),
          MEDIA_RETRY_MS,
          'Media retry timed out'
        );
        diag('retry-refresh-ok', { mediaType, urlNow: Boolean(media.url), directPathNow: Boolean(media.directPath) });
        return await streamToBuffer(await downloadContentFromMessage(media, mediaType));
      } catch (retryErr) {
        logger.warn(`[VV] Media retry failed (${retryErr.message})`);
        diag('retry-refresh-error', {
          mediaType,
          error: retryErr.message,
          stack: String(retryErr.stack || '').slice(0, 1500)
        });
      }
    }

    // Last resort: let Baileys request a fresh upload on 404/410 from the primary device.
    const context = typeof sock.updateMediaMessage === 'function' && messageKey?.id
      ? { logger, reuploadRequest: (msg) => sock.updateMediaMessage(msg) }
      : undefined;
    try {
      return await downloadMediaMessage(
        message && Object.keys(message).length
          ? { key: messageKey, message }
          : buildMediaMessage(messageKey, media, vType),
        'buffer',
        {},
        context
      );
    } catch (finalErr) {
      diag('download-final-error', {
        mediaType,
        error: finalErr.message,
        stack: String(finalErr.stack || '').slice(0, 1500)
      });
      throw finalErr;
    }
  }
}

/**
 * Downloads and resends View-Once media from a quoted message
 */
async function vvCommand(sock, from, rawMessage, reply = null, customDownloader = null) {
  logger.info(`[VV] Executing .vv for ${from || 'direct'}`);
  diag('vv-start', {
    jid: maskJid(from),
    platformEnv: process.env.WA_PLATFORM || null,
    hasReplyFn: Boolean(reply),
    hasCustomDownloader: Boolean(customDownloader),
    commandMsg: summarizeMessage(rawMessage?.message || {})
  });

  const state = ensureCacheListener(sock);

  const safeSend = async (content) => {
    if (reply) {
      const payload = typeof content === 'object' && content.text ? content.text : content;
      return await reply(payload);
    }
    if (sock && from) {
      try {
        return await sock.sendMessage(from, content, { quoted: rawMessage });
      } catch (err) {
        logger.warn(`[VV] Quoted reply failed (${err.message}), sending directly.`);
        return await sock.sendMessage(from, content);
      }
    }
  };

  // Loading reactions
  if (sock && from && rawMessage?.key) {
    const loadEmojis = ['⏳', '🔓', '👁️'];
    for (const emoji of loadEmojis) {
      try {
        await sock.sendMessage(from, { react: { text: emoji, key: rawMessage.key } });
      } catch (e) {
        logger.warn(`[VV] Reaction failed: ${e.message}`);
      }
    }
  }

  // Unwrap incoming command message in case chat has disappearing messages enabled
  const { inner: rootMsg } = unwrapContent(rawMessage?.message);
  const contextInfo =
    rootMsg?.extendedTextMessage?.contextInfo ||
    rootMsg?.imageMessage?.contextInfo ||
    rootMsg?.videoMessage?.contextInfo ||
    rootMsg?.audioMessage?.contextInfo ||
    rootMsg?.documentMessage?.contextInfo;

  const quoted = contextInfo?.quotedMessage;
  if (!quoted) {
    logger.warn('[VV] No quoted message found in contextInfo.');
    return await safeSend({ text: '❌ Please reply to a View-Once message.' });
  }

  const { inner: quotedInner, isWrappedViewOnce } = unwrapContent(quoted);
  const quotedType = getMediaType(quotedInner);
  const quotedMedia = quotedType ? quotedInner[quotedType] : null;
  const quotedIsViewOnce = Boolean(
    quotedMedia && (isWrappedViewOnce || quotedMedia.viewOnce === true || quoted.viewOnce === true)
  );

  const stanzaId = contextInfo?.stanzaId;
  const originalKey = {
    remoteJid: from,
    fromMe: false,
    ...(stanzaId ? { id: stanzaId } : {}),
    ...(contextInfo?.participant ? { participant: contextInfo.participant } : {})
  };

  diag('vv-quote', {
    stanzaId: stanzaId || null,
    quotedIsViewOnce,
    quotedType,
    canDownload: quotedMedia ? canDownload(quotedMedia) : false,
    hasMediaKey: quotedMedia ? hasMediaKey(quotedMedia) : false,
    content: summarizeMessage(quoted)
  });

  let resolved = null;

  if (quotedMedia) {
    if (!quotedIsViewOnce) {
      logger.warn('[VV] Quoted message is a media message but not View-Once.');
      diag('vv-reject', { reason: 'media-not-viewonce' });
      return await safeSend({ text: '❌ That\'s not a View-Once message.' });
    }

    if (canDownload(quotedMedia) || hasMediaKey(quotedMedia)) {
      // Direct: either the quote still carries the download keys, or it has a
      // mediaKey and updateMediaMessage can refill url/directPath.
      resolved = { media: quotedMedia, vType: quotedType, message: quoted, messageKey: originalKey };
      diag('vv-resolve', { branch: 'direct-quote', vType: quotedType });
    } else {
      // WhatsApp strips the download keys from quoted view-once replies.
      // 1) reuse the media cached at arrival, 2) otherwise ask the sender's device to resend.
      logger.info('[VV] Quoted view-once has no mediaKey, attempting cache/resend recovery...');
      const cached = stanzaId ? state?.cache.get(stanzaId) : null;
      resolved = cached || (await recoverFromServer(sock, state, originalKey));
      diag('vv-resolve', { branch: cached ? 'arrival-cache' : 'resend', recovered: Boolean(resolved) });
    }
  } else {
    const textOnly = Boolean(
      quotedInner.conversation || quotedInner.extendedTextMessage || quotedInner.reactionMessage
    );
    if (textOnly) {
      logger.warn('[VV] Quoted message is a text message, not View-Once.');
      diag('vv-reject', { reason: 'text-quote' });
      return await safeSend({ text: '❌ That\'s not a View-Once message.' });
    }

    const cached = stanzaId ? state?.cache.get(stanzaId) : null;
    resolved = cached || (await recoverFromServer(sock, state, originalKey));
    diag('vv-resolve', { branch: cached ? 'arrival-cache' : 'resend', recovered: Boolean(resolved) });
  }

  if (!resolved) {
    logger.warn('[VV] View-Once media could not be recovered.');
    diag('vv-unavailable', { stanzaId: stanzaId || null });
    return await safeSend({
      text: '❌ View-Once media is unavailable here. WhatsApp no longer delivers View-Once content to linked devices like this bot, so ask the sender to resend it as a normal photo, video, or voice note.'
    });
  }

  if (!resolved.messageKey) {
    resolved.messageKey = resolved.key || originalKey;
  }

  const { media, vType } = resolved;

  try {
    const mediaType = vType.replace('Message', ''); // 'image' | 'video' | 'audio'
    logger.info(`[VV] Downloading ${mediaType}...`);

    const buffer = await downloadViewOnce(sock, resolved, customDownloader, mediaType);

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new Error('Downloaded media buffer is empty.');
    }

    const creditText = customDownloader ? '' : `\n\n> *KHAN MD BOT*     *POWERED BY MOAZZAM*`;
    const baseCaption = media.caption || '';

    if (vType === 'imageMessage') {
      const caption = customDownloader
        ? baseCaption
        : (baseCaption ? `✅ *View-Once Image Downloaded*\n\n📝 *Caption:* ${baseCaption}${creditText}` : `✅ *View-Once Image Downloaded*${creditText}`);
      await safeSend({ image: buffer, caption, mimetype: media.mimetype || 'image/jpeg' });
    } else if (vType === 'videoMessage') {
      const caption = customDownloader
        ? baseCaption
        : (baseCaption ? `✅ *View-Once Video Downloaded*\n\n📝 *Caption:* ${baseCaption}${creditText}` : `✅ *View-Once Video Downloaded*${creditText}`);
      await safeSend({ video: buffer, caption, mimetype: media.mimetype || 'video/mp4' });
    } else if (vType === 'audioMessage') {
      await safeSend({
        audio: buffer,
        mimetype: media.mimetype || 'audio/mp4',
        ptt: Boolean(media.ptt)
      });
    }

    logger.success(`[VV] Successfully delivered ${mediaType} to ${from}`);
    diag('vv-delivered', { vType, bytes: buffer.length });
  } catch (e) {
    logger.error(`[VV] Error downloading View-Once: ${e.message}`, e);
    diag('vv-error', { error: e.message, stack: String(e.stack || '').slice(0, 2000) });
    await safeSend({ text: `❌ Failed to download View-Once media: ${e.message}` });
  }
}

module.exports = {
  name: 'vv',
  description: 'Download and open View-Once image, video, or voice note',
  category: 'media',
  aliases: ['viewonce', 'readviewonce', 'antiviewonce', 'rvo'],
  usage: '.vv (reply to a View-Once message)',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, rawMessage, from, reply, customDownloader }) {
    await vvCommand(sock, from, rawMessage, reply, customDownloader);
  },

  vvCommand,

  // Exported for tests
  unwrapContent,
  getMediaType,
  hasMediaKey,
  canDownload,
  cacheViewOnce,
  getState,
  diag
};
