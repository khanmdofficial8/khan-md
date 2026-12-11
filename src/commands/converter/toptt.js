const mediaUtils = require('../../helpers/mediaUtils');
const { convertToPtt } = require('../../helpers/mediaConverterUtils');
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
    return { error: 'Reply to an audio or video message with *.toptt*.' };
  }
  return { info, key: rawMessage.key, message: rawMessage.message };
}

const formatDuration = (seconds) => {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};

module.exports = {
  name: 'toptt',
  description: 'Convert audio into a WhatsApp voice note (PTT)',
  category: 'media',
  aliases: ['tovn', 'ptt', 'voicenote'],
  usage: '.toptt (reply to an audio or video message)',
  permission: 'all',
  cooldown: 5,

  async execute({ sock, from, reply, rawMessage }) {
    const source = resolveMedia(rawMessage, from);
    if (source.error) return await reply(formatError(source.error));

    try {
      const input = await mediaUtils.downloadMessage(sock, { key: source.key, message: source.message });
      if (!input || !input.length) throw new Error('the media download was empty');

      const { buffer, seconds } = await convertToPtt(input, source.info.mimetype);

      // ptt + Ogg/Opus is what makes WhatsApp render this as a real voice note.
      await sock.sendMessage(from, {
        audio: buffer,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
        seconds
      }, { quoted: rawMessage });

      await reply(formatCard('VOICE NOTE SENT', [
        `✅ *Format:* Ogg / Opus (PTT)`,
        `⏱️ *Duration:* ${formatDuration(seconds)}`,
        `📦 *Size:* ${mediaUtils.formatBytes(buffer.length)}`,
        `🎙️ Sent as a real voice note — hold the mic icon to play.`
      ]));
    } catch (err) {
      logger.warn(`[toptt] Conversion failed: ${err.message}`);
      await reply(formatError(`Could not convert this media to a voice note.\n\n_${err.message}_\n\nSupported: audio and video messages.`));
    }
  }
};
