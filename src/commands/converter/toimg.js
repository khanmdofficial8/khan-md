const mediaUtils = require('../../helpers/mediaUtils');
const stickerUtils = require('../../helpers/stickerUtils');
const logger = require('../../helpers/logger');
const { formatError } = require('../../helpers/formatters');

function resolveSticker(rawMessage, from) {
  const quoted = mediaUtils.getQuoted(rawMessage);
  if (quoted) {
    const info = mediaUtils.describeMessage(quoted.message);
    if (info.type !== 'sticker') return null;
    return {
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
  if (info.type !== 'sticker') return null;
  return { key: rawMessage.key, message: rawMessage.message };
}

module.exports = {
  name: 'toimg',
  description: 'Convert a sticker (static or animated) into an image or video',
  category: 'media',
  aliases: ['toimage', 'stickerimg'],
  usage: '.toimg (reply to a sticker)',
  permission: 'all',
  cooldown: 3,

  async execute({ sock, from, reply, rawMessage }) {
    const source = resolveSticker(rawMessage, from);
    if (!source) {
      return await reply(formatError('Reply to a sticker with *.toimg*.'));
    }

    try {
      const sticker = await mediaUtils.downloadMessage(sock, source);

      if (stickerUtils.isAnimatedWebp(sticker)) {
        try {
          const video = await stickerUtils.convertAnimatedStickerToVideo(sticker);
          return await sock.sendMessage(from, {
            video,
            mimetype: 'video/mp4',
            caption: '🎞️ *Animated sticker converted to video*\n\n> *KHAN MD BOT*     *POWERED BY MOAZZAM*'
          }, { quoted: rawMessage });
        } catch (animErr) {
          logger.warn(`[toimg] Animated conversion failed, falling back to first frame: ${animErr.message}`);
          const png = stickerUtils.convertStickerToImage(sticker);
          return await sock.sendMessage(from, {
            image: png,
            caption: '🖼️ *Sticker converted to image* (first frame — animation could not be preserved)'
          }, { quoted: rawMessage });
        }
      }

      const png = stickerUtils.convertStickerToImage(sticker);
      await sock.sendMessage(from, {
        image: png,
        caption: '🖼️ *Sticker converted to image*'
      }, { quoted: rawMessage });
    } catch (err) {
      logger.warn(`[toimg] Conversion failed: ${err.message}`);
      await reply(formatError(`Could not convert this sticker to an image.\n\n_${err.message}_`));
    }
  }
};
