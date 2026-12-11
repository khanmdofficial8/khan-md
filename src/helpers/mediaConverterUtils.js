/**
 * KHAN MD - Media Converter Helpers
 * FFmpeg-based audio/video conversions for the Media Converter menu.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const FFMPEG = require('ffmpeg-static');
const { mimeExtension } = require('./mediaUtils');

const TMP_DIR = path.join(process.cwd(), 'temp', 'converter');
const TIMEOUT_MS = 120000;
const MAX_PTT_BYTES = 15 * 1024 * 1024;

const ensureTmp = () => fs.mkdirSync(TMP_DIR, { recursive: true });

const tmpPath = (ext) => path.join(TMP_DIR, `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`);

function cleanup(files) {
  for (const file of files) {
    try { fs.unlinkSync(file); } catch (e) {}
  }
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args],
      { timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = String(stderr || '').trim().split('\n').filter(Boolean).slice(-2).join(' ');
          return reject(new Error(detail || err.message || 'ffmpeg failed'));
        }
        resolve();
      });
  });
}

function probe(file) {
  return new Promise((resolve) => {
    execFile(FFMPEG, ['-hide_banner', '-i', file], { timeout: 30000 },
      (err, stdout, stderr) => {
        const text = String(stderr || '');
        const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
        const duration = d ? (+d[1]) * 3600 + (+d[2]) * 60 + parseFloat(d[3]) : null;
        const audio = /Audio:\s*([a-zA-Z0-9_]+)/.exec(text);
        const video = /Video:\s*([a-zA-Z0-9_]+)/.exec(text);
        resolve({
          duration,
          audioCodec: audio ? audio[1].toLowerCase() : null,
          videoCodec: video ? video[1].toLowerCase() : null,
          hasAudio: Boolean(audio)
        });
      });
  });
}

const inputExtension = (mimetype) => mimeExtension(mimetype) || 'bin';

function inputFileFor(buffer, mimetype) {
  ensureTmp();
  const inPath = tmpPath(inputExtension(mimetype));
  fs.writeFileSync(inPath, buffer);
  return inPath;
}

/**
 * Converts any supported audio or video buffer to MP3 (192 kbps, 44.1 kHz).
 *
 * @param {Buffer} buffer
 * @param {string} [mimetype]
 * @returns {Promise<{ buffer: Buffer, duration: number | null }>}
 */
async function convertToMp3(buffer, mimetype) {
  const inPath = inputFileFor(buffer, mimetype);
  const outPath = tmpPath('mp3');
  try {
    await runFfmpeg([
      '-i', inPath, '-vn', '-map', '0:a:0',
      '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100',
      '-map_metadata', '-1', outPath
    ]);
    const out = fs.readFileSync(outPath);
    if (!out.length) throw new Error('conversion produced an empty MP3 file');
    const info = await probe(outPath);
    if (info.audioCodec !== 'mp3') throw new Error('conversion did not produce a valid MP3 file');
    return { buffer: out, duration: info.duration };
  } finally {
    cleanup([inPath, outPath]);
  }
}

/**
 * Converts any supported audio buffer to a WhatsApp PTT voice note
 * (Ogg/Opus, mono, 48 kHz, VoIP mode).
 *
 * @param {Buffer} buffer
 * @param {string} [mimetype]
 * @returns {Promise<{ buffer: Buffer, seconds: number, duration: number | null }>}
 */
async function convertToPtt(buffer, mimetype) {
  const inPath = inputFileFor(buffer, mimetype);
  const outPath = tmpPath('ogg');
  try {
    await runFfmpeg([
      '-i', inPath, '-vn', '-map', '0:a:0',
      '-ac', '1', '-ar', '48000',
      '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip',
      '-map_metadata', '-1', outPath
    ]);
    const out = fs.readFileSync(outPath);
    if (!out.length) throw new Error('conversion produced an empty voice note');
    if (out.length > MAX_PTT_BYTES) throw new Error('the voice note is too large for WhatsApp (over 15 MB)');
    const info = await probe(outPath);
    if (info.audioCodec !== 'opus') throw new Error('conversion did not produce an Opus voice note');
    return {
      buffer: out,
      seconds: Math.max(1, Math.round(info.duration || 1)),
      duration: info.duration
    };
  } finally {
    cleanup([inPath, outPath]);
  }
}

module.exports = {
  convertToMp3,
  convertToPtt,
  probe
};
