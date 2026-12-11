const mediaUtils = require('../../helpers/mediaUtils');
const soundSticker = require('../../helpers/soundStickerUtils');
const logger = require('../../helpers/logger');
const { formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'vcsticker',
  description: 'Convert a video into an animated sticker that keeps its original sound',
  category: 'utility',
  aliases: ['soundsticker', 'stickerwithsound'],
  usage: '.vcsticker (reply to a video with sound)',
  permission: 'all',
  cooldown: 5,

  async execute({ sock, from, reply, rawMessage }) {
    const direct = mediaUtils.describeMessage(rawMessage.message);
    const quoted = mediaUtils.getQuoted(rawMessage);
    const quotedInfo = quoted ? mediaUtils.describeMessage(quoted.message) : null;

    let source = null;
    if (direct.type === 'video') {
      source = { info: direct, key: rawMessage.key, message: rawMessage.message };
    } else if (quotedInfo && quotedInfo.type === 'video') {
      source = {
        info: quotedInfo,
        key: {
          remoteJid: from,
          id: quoted.stanzaId,
          fromMe: false,
          participant: quoted.participant || undefined
        },
        message: quoted.message
      };
    }

    if (!source) {
      return await reply(formatError(
        'Reply to a video with sound (or send a video with *.vcsticker* in the caption).'
      ));
    }

    try {
      const buffer = await mediaUtils.downloadMessage(sock, {
        key: source.key,
        message: source.message
      });

      const prepared = soundSticker.prepareSoundSticker(buffer, source.info.mimetype);
      const sent = await soundSticker.sendSoundSticker(sock, from, {
        ...prepared,
        quoted: rawMessage
      });

      if (!sent.embeddedAudioBytes) {
        throw new Error('Sound track could not be embedded in the sticker.');
      }

      const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
      const msg = [
        '╭━━━〔 🎙️ SOUND STICKER SENT 〕━━━╮',
        '┃ ✅ *Status:* Delivered',
        `┃ ⏱️ *Duration:* ${prepared.duration.toFixed(1)}s (max 6s)`,
        `┃ 🎞️ *Sticker:* ${kb(sent.stickerBytes)} animated WebP`,
        `┃ 🔊 *Audio:* ${kb(sent.audioBytes)} Ogg/Opus`,
        '┃',
        '┃ Tap the audio icon on the sticker to hear',
        '┃ the original sound (plays 3 loops).',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      logger.info(`[vcsticker] Sent sound sticker to ${from} (${prepared.duration.toFixed(1)}s, embedded ${sent.embeddedAudioBytes}B)`);
      return await reply(msg);
    } catch (err) {
      logger.warn(`[vcsticker] Failed: ${err.message}`);
      const detail = err.code === 'NO_AUDIO'
        ? err.message
        : `Sound sticker creation failed.\n\n_${err.message}_`;
      return await reply(formatError(detail));
    }
  }
};
