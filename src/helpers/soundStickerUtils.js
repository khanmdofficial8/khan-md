/**
 * KHAN MD - Sound Sticker (audio-enabled sticker) helpers.
 *
 * WhatsApp sound stickers are regular animated WebP stickers whose StickerMessage
 * carries a complete AudioMessage in protobuf field 26. Baileys' schema has no
 * such field, so StickerMessage.encode is patched to append the pre-encoded
 * audio bytes for stickers registered by fileSha256.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');
const { proto, prepareWAMessageMedia, generateWAMessageFromContent } = require('@whiskeysockets/baileys');

const logger = require('./logger');

const TMP_DIR = path.join(process.cwd(), 'temp', 'vcsticker');
const AUDIO_MIMETYPE = 'audio/ogg; codecs=opus';
const STICKER_AUDIO_FIELD = 26;
const STICKER_AUDIO_TAG = (STICKER_AUDIO_FIELD << 3) | 2;
const PATCH_FLAG = Symbol.for('khanmd.sound-sticker.encode-patched');
const AUDIO_TTL_MS = 60 * 60 * 1000;
const MAX_SECONDS = 6;
const STICKER_SIZE = 512;
const PREFERRED_MAX_BYTES = 500 * 1024;
const HARD_MAX_BYTES = 950 * 1024;

// fileSha256 (base64) -> { bytes, expiresAt }. Kept for an hour so WhatsApp's
// re-encrypt/resend requests also carry the audio.
const pendingAudio = new Map();

const INPUT_EXT = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/3gpp': '3gp'
};

const ensureTmp = () => fs.mkdirSync(TMP_DIR, { recursive: true });

const runFfmpeg = (args, opts = {}) => execFileSync(
  FFMPEG,
  ['-hide_banner', '-loglevel', 'error', '-y', ...args],
  { timeout: 120000, stdio: ['ignore', 'ignore', 'pipe'], ...opts }
);

const isWebp = (buf) => buf && buf.length > 12
  && buf.slice(0, 4).toString('latin1') === 'RIFF'
  && buf.slice(8, 12).toString('latin1') === 'WEBP';

const keyOf = (fileSha256) => Buffer.from(fileSha256 || []).toString('base64');

function attachAudio(fileSha256, audioBytes) {
  if (!fileSha256 || !audioBytes) return;
  pendingAudio.set(keyOf(fileSha256), { bytes: audioBytes, expiresAt: Date.now() + AUDIO_TTL_MS });
}

function installStickerAudioPatch() {
  const StickerMessage = proto.Message.StickerMessage;
  if (StickerMessage.encode[PATCH_FLAG]) return;

  const originalEncode = StickerMessage.encode;
  const patched = function (message, writer) {
    const result = originalEncode.call(this, message, writer);
    try {
      if (message && message.fileSha256) {
        const entry = pendingAudio.get(keyOf(message.fileSha256));
        if (entry && entry.expiresAt > Date.now()) {
          result.uint32(STICKER_AUDIO_TAG).bytes(entry.bytes);
        }
      }
    } catch (e) {
      logger.warn(`[vcsticker] Could not embed audio in sticker: ${e.message}`);
    }
    return result;
  };
  patched[PATCH_FLAG] = true;
  StickerMessage.encode = patched;
}

installStickerAudioPatch();

/** Reads a base-128 varint; returns [value, nextOffset]. */
function readVarint(buf, pos) {
  let value = 0;
  let shift = 0;
  for (;;) {
    const byte = buf[pos++];
    if (byte === undefined) throw new Error('unexpected end of protobuf');
    value += (byte & 0x7f) * 2 ** shift;
    if (!(byte & 0x80)) return [value, pos];
    shift += 7;
    if (shift > 49) throw new Error('varint too long');
  }
}

/** Returns the payload of a length-delimited top-level field, or null. */
function findBytesField(buf, fieldNo) {
  let pos = 0;
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    if (wire === 0) { [, pos] = readVarint(buf, pos); continue; }
    if (wire === 1) { pos += 8; continue; }
    if (wire === 2) {
      let len;
      [len, pos] = readVarint(buf, pos);
      const end = pos + len;
      if (field === fieldNo) return buf.slice(pos, end);
      pos = end;
      continue;
    }
    if (wire === 5) { pos += 4; continue; }
    throw new Error(`unsupported protobuf wire type ${wire}`);
  }
  return null;
}

/**
 * Encodes an outgoing Message and returns the size of the AudioMessage embedded
 * inside its StickerMessage (field 26), or null when missing.
 */
function embeddedAudioLength(messageObject) {
  const encoded = Buffer.from(proto.Message.encode(messageObject).finish());
  const sticker = findBytesField(encoded, 26);
  if (!sticker) return null;
  const audio = findBytesField(sticker, STICKER_AUDIO_FIELD);
  return audio ? audio.length : null;
}

/** Uses ffmpeg's banner output to read duration and audio-stream presence. */
function probeVideo(file) {
  let stderr = '';
  try {
    execFileSync(FFMPEG, ['-hide_banner', '-i', file], {
      timeout: 30000,
      stdio: ['ignore', 'ignore', 'pipe']
    });
  } catch (e) {
    stderr = e.stderr ? e.stderr.toString() : '';
  }
  const match = stderr.match(/Duration:\s(\d+):(\d+):(\d+(?:\.\d+)?)/);
  const duration = match
    ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
    : null;
  const hasAudio = /Stream #\d+:\d+[^\n]*: Audio:/.test(stderr);
  return { duration, hasAudio };
}

function encodeAnimatedWebp(inPath, duration) {
  ensureTmp();
  const outPath = path.join(TMP_DIR, `out_${crypto.randomBytes(6).toString('hex')}.webp`);
  const pad = `scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
  const attempts = [
    { fps: 15, q: 55 },
    { fps: 12, q: 50 },
    { fps: 10, q: 45 },
    { fps: 8, q: 38 }
  ];

  let last = null;
  try {
    for (const attempt of attempts) {
      runFfmpeg([
        '-t', duration.toFixed(3), '-i', inPath,
        '-vf', `fps=${attempt.fps},${pad}`,
        '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(attempt.q),
        '-loop', '0', '-an', '-f', 'webp', outPath
      ]);
      const buf = fs.readFileSync(outPath);
      if (!isWebp(buf)) throw new Error('Conversion produced an invalid WebP file');
      last = buf;
      if (buf.length <= PREFERRED_MAX_BYTES) return buf;
    }
    if (last && last.length <= HARD_MAX_BYTES) return last;
    throw new Error('Sticker is too heavy even at the lowest quality. Try a shorter video.');
  } finally {
    try { fs.unlinkSync(outPath); } catch (e) {}
  }
}

function extractOpus(inPath, duration) {
  ensureTmp();
  const id = crypto.randomBytes(6).toString('hex');
  const wavPath = path.join(TMP_DIR, `audio_${id}.wav`);
  const oggPath = path.join(TMP_DIR, `audio_${id}.ogg`);
  const seconds = duration.toFixed(3);

  try {
    runFfmpeg([
      '-t', seconds, '-i', inPath,
      '-vn', '-map', '0:a:0',
      '-af', `aresample=48000:first_pts=0,apad=whole_dur=${seconds}`,
      '-ac', '1', '-c:a', 'pcm_s16le', '-t', seconds, wavPath
    ]);
    runFfmpeg(['-i', wavPath, '-c:a', 'libopus', '-b:a', '32k', '-map_metadata', '-1', oggPath]);
    const pcm = execFileSync(FFMPEG, [
      '-hide_banner', '-loglevel', 'error', '-i', oggPath,
      '-vn', '-f', 's16le', '-ac', '1', '-ar', '8000', '-'
    ], { timeout: 30000, maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    return { ogg: fs.readFileSync(oggPath), waveform: waveformFromPcm(pcm) };
  } finally {
    for (const file of [wavPath, oggPath]) {
      try { fs.unlinkSync(file); } catch (e) {}
    }
  }
}

/** Reduces 16-bit mono PCM to 64 loudness bars (0-100), as WhatsApp expects. */
function waveformFromPcm(pcm, bars = 64) {
  const samples = Math.floor(pcm.length / 2);
  const levels = new Array(bars).fill(0);
  if (!samples) return Uint8Array.from(levels);
  const perBar = Math.max(1, Math.floor(samples / bars));
  for (let bar = 0; bar < bars; bar++) {
    const from = bar * perBar;
    const to = Math.min(samples, from + perBar);
    let sum = 0;
    for (let i = from; i < to; i++) sum += Math.abs(pcm.readInt16LE(i * 2));
    levels[bar] = to > from ? sum / (to - from) : 0;
  }
  const peak = Math.max(...levels) || 1;
  return Uint8Array.from(levels.map((v) => Math.round((v / peak) * 100)));
}

/**
 * Converts a video buffer into a matched animated WebP + Ogg/Opus pair.
 * Throws NO_AUDIO when the source has no audio stream.
 */
function prepareSoundSticker(inputBuffer, mimetype) {
  ensureTmp();
  const id = crypto.randomBytes(6).toString('hex');
  const ext = INPUT_EXT[String(mimetype || '').split(';')[0].trim().toLowerCase()] || 'mp4';
  const inPath = path.join(TMP_DIR, `in_${id}.${ext}`);

  try {
    fs.writeFileSync(inPath, inputBuffer);
    const info = probeVideo(inPath);
    if (!info.hasAudio) {
      const err = new Error('This video has no audio track. Use *.sticker* for a silent animated sticker.');
      err.code = 'NO_AUDIO';
      throw err;
    }
    if (!info.duration || info.duration < 0.3) {
      throw new Error('Could not read a usable video duration.');
    }

    const duration = Math.min(info.duration, MAX_SECONDS);
    const webp = encodeAnimatedWebp(inPath, duration);
    const { ogg, waveform } = extractOpus(inPath, duration);

    return {
      webp,
      ogg,
      seconds: Math.max(1, Math.round(duration)),
      duration,
      waveform
    };
  } finally {
    try { fs.unlinkSync(inPath); } catch (e) {}
  }
}

/**
 * Uploads the audio and sticker, embeds the AudioMessage in StickerMessage
 * field 26 and relays the final sticker to `chatJid`.
 */
async function sendSoundSticker(sock, chatJid, { webp, ogg, seconds, waveform, quoted }) {
  const uploadOpts = { upload: sock.waUploadToServer };

  const audioUp = await prepareWAMessageMedia(
    { audio: ogg, mimetype: AUDIO_MIMETYPE, seconds },
    uploadOpts
  );
  const stickerUp = await prepareWAMessageMedia(
    { sticker: webp, isAnimated: true },
    uploadOpts
  );

  const uploadedAudio = audioUp.audioMessage;
  const audioBytes = proto.Message.AudioMessage.encode(proto.Message.AudioMessage.create({
    url: uploadedAudio.url,
    mimetype: AUDIO_MIMETYPE,
    fileSha256: uploadedAudio.fileSha256,
    fileLength: uploadedAudio.fileLength,
    seconds,
    ptt: true,
    mediaKey: uploadedAudio.mediaKey,
    fileEncSha256: uploadedAudio.fileEncSha256,
    directPath: uploadedAudio.directPath,
    mediaKeyTimestamp: uploadedAudio.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
    waveform
  })).finish();

  const sticker = stickerUp.stickerMessage;
  sticker.isAnimated = true;
  sticker.width = STICKER_SIZE;
  sticker.height = STICKER_SIZE;

  try {
    const channelPromotion = require('../services/channelPromotionService');
    sticker.contextInfo = channelPromotion.getChannelContextInfo(sticker.contextInfo);
  } catch (e) {}

  attachAudio(sticker.fileSha256, Buffer.from(audioBytes));

  const userJid = chatJid.endsWith('@lid') && sock.user?.lid ? sock.user.lid : sock.user?.id;
  const message = generateWAMessageFromContent(
    chatJid,
    { stickerMessage: sticker },
    { quoted, userJid }
  );

  const embeddedAudioBytes = embeddedAudioLength(message.message);
  await sock.relayMessage(chatJid, message.message, { messageId: message.key.id });

  try {
    require('../services/autoReactService').recordBotMessageId(message.key.id);
  } catch (e) {}

  return { key: message.key, embeddedAudioBytes, stickerBytes: webp.length, audioBytes: ogg.length };
}

module.exports = {
  AUDIO_MIMETYPE,
  STICKER_AUDIO_FIELD,
  embeddedAudioLength,
  installStickerAudioPatch,
  prepareSoundSticker,
  sendSoundSticker
};
