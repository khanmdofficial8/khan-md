const axios = require('axios');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const { formatError } = require('../../helpers/formatters');

const LANG_ALIASES = {
  ur: 'ur', urdu: 'ur',
  hi: 'hi', hindi: 'hi',
  en: 'en', eng: 'en', english: 'en',
  ar: 'ar', arabic: 'ar',
  pa: 'pa', punjabi: 'pa',
  bn: 'bn', bengali: 'bn', bangla: 'bn',
  ta: 'ta', tamil: 'ta',
  te: 'te', telugu: 'te',
  tr: 'tr', turkish: 'tr',
  es: 'es', spanish: 'es',
  fr: 'fr', french: 'fr',
  de: 'de', german: 'de',
  it: 'it', italian: 'it',
  pt: 'pt', portuguese: 'pt',
  ru: 'ru', russian: 'ru',
  ja: 'ja', japanese: 'ja',
  ko: 'ko', korean: 'ko',
  zh: 'zh-CN', chinese: 'zh-CN',
  id: 'id', indonesian: 'id',
  nl: 'nl', dutch: 'nl'
};

/**
 * Detects target TTS language code from script or Roman Urdu/Hindi keywords
 */
function detectLanguage(text) {
  if (/[\u0900-\u097F]/.test(text)) return 'hi'; // Devanagari (Hindi)
  if (/[\u0600-\u06FF]/.test(text)) {
    return /[ٹڈڑںہئےکگچپژ]/.test(text) ? 'ur' : 'ar'; // Urdu vs Arabic
  }
  if (/[\u0980-\u09FF]/.test(text)) return 'bn'; // Bengali
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta'; // Tamil
  if (/[\u0400-\u04FF]/.test(text)) return 'ru'; // Russian
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh-CN'; // Chinese
  if (/[\u3040-\u30FF]/.test(text)) return 'ja'; // Japanese
  if (/[\uAC00-\uD7AF]/.test(text)) return 'ko'; // Korean

  // Roman Urdu / Hindi detection
  if (/\b(assalam|alaikum|kaise|kaisa|kya|hai|hain|tum|aap|mein|mera|tera|bhai|yaar|shukriya|namaste|theek|acha|nahi|karo|raha|rahi)\b/i.test(text)) {
    return 'ur';
  }

  return 'en';
}

/**
 * Converts an MP3 buffer into WhatsApp-compatible OGG Opus voice note buffer
 */
function convertMp3ToOggOpus(mp3Buffer) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath || 'ffmpeg', [
      '-i', 'pipe:0',
      '-c:a', 'libopus',
      '-b:a', '64k',
      '-vbr', 'on',
      '-ar', '48000',
      '-ac', '1',
      '-f', 'ogg',
      'pipe:1'
    ]);

    const chunks = [];
    proc.stdout.on('data', chunk => chunks.push(chunk));
    proc.stderr.on('data', () => {});
    proc.on('error', reject);
    proc.on('close', (code) => {
      const oggBuffer = Buffer.concat(chunks);
      if (code === 0 && oggBuffer.length > 0) {
        resolve(oggBuffer);
      } else {
        reject(new Error(`Audio conversion failed (FFmpeg code ${code})`));
      }
    });

    proc.stdin.on('error', () => {});
    proc.stdin.write(mp3Buffer);
    proc.stdin.end();
  });
}

module.exports = {
  name: 'voice',
  description: 'Generate speech audio in all languages (Urdu, Hindi, English, Arabic, etc.)',
  category: 'ai',
  aliases: ['aivoice', 'narrate', 'tts'],
  usage: '.voice [lang] [text] (e.g. .voice ur السلام علیکم or .voice hi नमस्ते)',
  permission: 'all',
  cooldown: 3,

  async execute({ args, text, sock, from, rawMessage, reply }) {
    const rawText = (text || '').trim();
    if (!rawText) {
      return await reply(formatError(
        'Please enter text for the AI voice to speak.\n' +
        'Examples:\n' +
        '• *.voice Hello welcome to KHAN MD*\n' +
        '• *.voice ur السلام علیکم دوستو*\n' +
        '• *.voice hi नमस्ते कैसे हो*'
      ));
    }

    let targetLang = '';
    let spokenText = rawText;

    if (args && args.length >= 2) {
      const firstWord = args[0].toLowerCase().trim();
      if (LANG_ALIASES[firstWord]) {
        targetLang = LANG_ALIASES[firstWord];
        spokenText = args.slice(1).join(' ').trim();
      }
    }

    if (!targetLang) {
      targetLang = detectLanguage(spokenText);
    }

    try {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(spokenText.slice(0, 200))}&tl=${encodeURIComponent(targetLang)}&client=tw-ob`;
      const res = await axios.get(url, {
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        timeout: 10000
      });

      const mp3Buffer = Buffer.from(res.data);
      if (!mp3Buffer || mp3Buffer.length < 100) {
        throw new Error('TTS service returned an empty audio file.');
      }

      const oggBuffer = await convertMp3ToOggOpus(mp3Buffer);

      await sock.sendMessage(from, {
        audio: oggBuffer,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true
      }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(`Failed to generate AI voice (${targetLang}): ${err.message}`));
    }
  }
};
