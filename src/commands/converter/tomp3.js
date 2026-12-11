const mediaUtils = require('../../helpers/mediaUtils');
const { convertToMp3 } = require('../../helpers/mediaConverterUtils');
const logger = require('../../helpers/logger');
const { formatCard, formatError } = require('../../helpers/formatters');

const ALLOWED = new Set(['audio', 'video']);

function resolveMedia(rawMessage, from) {
  const quoted = mediaUtils.getQuoted(rawMessage);
  if (quoted) {
    const info = mediaUtils.describeMessage(quoted.message);
    if (!ALLOWED.has(info.type)) return { error: 'The quoted message is not audio or video.' };
    return {
      info,
      key: {
        remoteJid: from,
        id: quoted.stanzaId,
        fromMe: false,
        participant: quoted.participant || undefined
      },
      message: quoted.message
    };
  }
  const info = mediaUtils.describeMessage(rawMessage && rawMessage.message);
  if (!ALLOWED.has(info.type)) {
    return { error: 'Reply to an audio or video message with *.tomp3*.' };
  }
  return { info, key: rawMessage.key, message: rawMessage.message };
}

const formatDuration = (seconds) => {
  if (!seconds || !Number.isFinite(seconds)) return 'unknown';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};

module.exports = {
  name: 'tomp3',
  description: 'Convert audio or video media into an MP3 file',
  category: 'media',
  aliases: ['mp3file'],
  usage: '.tomp3 (reply to an audio or video message)',
  permission: 'all',
  cooldown: 5,

  async execute({ sock, from, reply, rawMessage }) {
    const source = resolveMedia(rawMessage, from);
    if (source.error) return await reply(formatError(source.error));

    try {
      const input = await mediaUtils.downloadMessage(sock, { key: source.key, message: source.message });
      if (!input || !input.length) throw new Error('the media download was empty');

      const { buffer, duration } = await convertToMp3(input, source.info.mimetype);

      await sock.sendMessage(from, {
        audio: buffer,
        mimetype: 'audio/mpeg',
        fileName: 'KHAN MD audio.mp3',
        caption: formatCard('MP3 CONVERTED', [
          `✅ *Source:* ${source.info.type === 'video' ? 'Video' : 'Audio'}`,
          `⏱️ *Duration:* ${formatDuration(duration)}`,
          `📦 *Size:* ${mediaUtils.formatBytes(buffer.length)}`,
          `🎧 *Bitrate:* 192 kbps`
        ])
      }, { quoted: rawMessage });
    } catch (err) {
      logger.warn(`[tomp3] Conversion failed: ${err.message}`);
      await reply(formatError(`Could not convert this media to MP3.\n\n_${err.message}_\n\nSupported: audio and video messages.`));
    }
  }
};
