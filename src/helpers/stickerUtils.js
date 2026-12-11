/**
 * KHAN MD - Sticker Helpers
 * Image/video -> WebP sticker conversion (ffmpeg-static) and EXIF pack metadata editing.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');

const TMP_DIR = path.join(process.cwd(), 'temp', 'sticker');

const INPUT_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov'
};

const ensureTmp = () => fs.mkdirSync(TMP_DIR, { recursive: true });

const runFfmpeg = (args) => execFileSync(
  FFMPEG,
  ['-hide_banner', '-loglevel', 'error', '-y', ...args],
  { timeout: 90000, stdio: ['ignore', 'ignore', 'pipe'] }
);

const isWebp = (buf) => buf
  && buf.length > 12
  && buf.slice(0, 4).toString('latin1') === 'RIFF'
  && buf.slice(8, 12).toString('latin1') === 'WEBP';

/**
 * Converts an image or video buffer into a WhatsApp-compatible WebP sticker.
 */
function convertToSticker(inputBuffer, mimetype, animated = false) {
  ensureTmp();
  const id = crypto.randomBytes(6).toString('hex');
  const ext = INPUT_EXT[String(mimetype || '').split(';')[0].trim().toLowerCase()] || (animated ? 'mp4' : 'jpg');
  const inPath = path.join(TMP_DIR, `in_${id}.${ext}`);
  const outPath = path.join(TMP_DIR, `out_${id}.webp`);
  const pad = 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';

  try {
    fs.writeFileSync(inPath, inputBuffer);
    if (animated) {
      runFfmpeg([
        '-t', '3', '-i', inPath,
        '-vf', `fps=15,${pad}`,
        '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '60',
        '-loop', '0', '-an', '-f', 'webp', outPath
      ]);
    } else {
      runFfmpeg([
        '-i', inPath,
        '-vf', pad,
        '-frames:v', '1',
        '-c:v', 'libwebp', '-lossless', '0', '-q:v', '70',
        '-an', outPath
      ]);
    }

    const out = fs.readFileSync(outPath);
    if (!isWebp(out)) throw new Error('Conversion produced an invalid WebP file');
    return out;
  } finally {
    for (const file of [inPath, outPath]) {
      try { fs.unlinkSync(file); } catch (e) {}
    }
  }
}

/**
 * Converts a sticker (WebP, animated or static) into a PNG image (first frame).
 */
function convertStickerToImage(stickerBuffer) {
  ensureTmp();
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(TMP_DIR, `in_${id}.webp`);
  const outPath = path.join(TMP_DIR, `out_${id}.png`);

  try {
    fs.writeFileSync(inPath, stickerBuffer);
    runFfmpeg(['-i', inPath, '-frames:v', '1', '-c:v', 'png', outPath]);
    return fs.readFileSync(outPath);
  } finally {
    for (const file of [inPath, outPath]) {
      try { fs.unlinkSync(file); } catch (e) {}
    }
  }
}

/**
 * Detects whether a WebP buffer is animated (contains ANIM/ANMF chunks).
 */
function isAnimatedWebp(buffer) {
  if (!isWebp(buffer)) return false;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.slice(offset, offset + 4).toString('latin1');
    if (id === 'ANIM' || id === 'ANMF') return true;
    const size = buffer.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2 ? 1 : 0);
  }
  return false;
}

/**
 * Converts an animated sticker into an MP4 video so the animation is preserved.
 * sharp (libvips) decodes the animated WebP into full RGBA frames; ffmpeg then
 * encodes the frame sequence.
 */
async function convertAnimatedStickerToVideo(stickerBuffer) {
  ensureTmp();
  const sharp = require('sharp');
  const meta = await sharp(stickerBuffer, { animated: true }).metadata();
  if (!meta.pages || meta.pages < 2) throw new Error('the sticker does not contain multiple frames');

  const { data, info } = await sharp(stickerBuffer, { animated: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const frameHeight = meta.pageHeight || meta.height;
  const frameCount = meta.pages;
  const delays = Array.isArray(meta.delay) ? meta.delay : [];
  const totalMs = delays.reduce((sum, ms) => sum + (Number(ms) || 0), 0) || frameCount * (1000 / 15);
  const fps = Math.min(30, Math.max(5, frameCount / (totalMs / 1000)));

  const id = crypto.randomBytes(6).toString('hex');
  const outPath = path.join(TMP_DIR, `out_${id}.mp4`);

  try {
    await new Promise((resolve, reject) => {
      const child = execFile_ffmpeg([
        '-f', 'rawvideo', '-pix_fmt', 'rgba',
        '-s', `${info.width}x${frameHeight}`, '-framerate', fps.toFixed(3),
        '-i', '-', '-an',
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
        '-movflags', '+faststart', outPath
      ]);
      let stderr = '';
      child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg failed: ${stderr.trim().split('\n').slice(-1)[0] || 'unknown error'}`));
      });
      child.stdin.on('error', () => {});
      child.stdin.end(data);
    });
    return fs.readFileSync(outPath);
  } finally {
    try { fs.unlinkSync(outPath); } catch (e) {}
  }
}

const execFile_ffmpeg = (args) => require('child_process').spawn(
  FFMPEG,
  ['-hide_banner', '-loglevel', 'error', '-y', ...args],
  { stdio: ['pipe', 'ignore', 'pipe'] }
);

// TIFF/EXIF header used by WhatsApp stickers (ImageDescription "WA" IFD entry).
const EXIF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x41, 0x57, 0x04, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00
]);

function buildExif({ packName, author, packId }) {
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': packId || 'com.khanmd.bot',
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    emojis: ['🤖']
  }), 'utf8');
  const attr = Buffer.from(EXIF_HEADER);
  attr.writeUInt32LE(json.length, 14);
  return Buffer.concat([attr, json]);
}

function parseChunks(webp) {
  const chunks = [];
  let offset = 12;
  while (offset + 8 <= webp.length) {
    const id = webp.slice(offset, offset + 4).toString('latin1');
    const size = webp.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > webp.length) break;
    chunks.push({ id, data: webp.slice(start, end) });
    offset = end + (size % 2 ? 1 : 0);
  }
  return chunks;
}

/**
 * Replaces the sticker pack name/author while preserving the original media chunks.
 */
function replaceStickerExif(webpBuffer, { packName, author, packId }) {
  if (!isWebp(webpBuffer)) throw new Error('Not a valid WebP sticker');

  const chunks = parseChunks(webpBuffer)
    .filter((c) => c.id !== 'EXIF' && c.id !== 'XMP ');

  // Flag EXIF presence on extended-format stickers (alpha/animation).
  const vp8x = chunks.find((c) => c.id === 'VP8X');
  if (vp8x && vp8x.data.length >= 4) {
    vp8x.data = Buffer.from(vp8x.data);
    vp8x.data[0] = vp8x.data[0] | 0x08;
  }

  chunks.push({ id: 'EXIF', data: buildExif({ packName, author, packId }) });

  const parts = [];
  for (const chunk of chunks) {
    const header = Buffer.alloc(8);
    header.write(chunk.id, 0, 'latin1');
    header.writeUInt32LE(chunk.data.length, 4);
    parts.push(header, chunk.data);
    if (chunk.data.length % 2) parts.push(Buffer.from([0]));
  }
  const body = Buffer.concat(parts);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}

const readStickerExif = (webpBuffer) => {
  if (!isWebp(webpBuffer)) return null;
  const chunk = parseChunks(webpBuffer).find((c) => c.id === 'EXIF');
  if (!chunk) return null;
  const text = chunk.data.toString('latin1');
  const jsonStart = text.indexOf('{');
  if (jsonStart === -1) return null;
  try {
    return JSON.parse(text.slice(jsonStart));
  } catch (e) {
    return null;
  }
};

module.exports = {
  convertToSticker,
  convertStickerToImage,
  convertAnimatedStickerToVideo,
  isAnimatedWebp,
  replaceStickerExif,
  readStickerExif,
  isWebp
};
