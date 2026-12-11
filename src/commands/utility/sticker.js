const mediaUtils = require('../../helpers/mediaUtils');
const stickerUtils = require('../../helpers/stickerUtils');
const logger = require('../../helpers/logger');
const { formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'sticker',
  description: 'Convert a replied (or attached) image/video into a WhatsApp sticker',
  category: 'utility',
  aliases: ['s', 'stiker'],
  usage: '.sticker (reply to image/video)',
  permission: 'all',
  cooldown: 3,

  async execute({ sock, from, reply, rawMessage }) {
    const direct = mediaUtils.describeMessage(rawMessage.message);
    const quoted = mediaUtils.getQuoted(rawMessage);
    const quotedInfo = quoted ? mediaUtils.describeMessage(quoted.message) : null;

    let source = null;
    if (direct.type === 'image' || direct.type === 'video') {
      source = { info: direct, key: rawMessage.key, message: rawMessage.message };
    } else if (quotedInfo && (quotedInfo.type === 'image' || quotedInfo.type === 'video')) {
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
      return await reply(formatError('Reply to an image or video (or send one with *.sticker* in the caption).'));
    }

    try {
      const buffer = await mediaUtils.downloadMessage(sock, {
        key: source.key,
        message: source.message
      });
      const webp = stickerUtils.convertToSticker(buffer, source.info.mimetype, source.info.type === 'video');
      await sock.sendMessage(from, { sticker: webp }, { quoted: rawMessage });
    } catch (err) {
      logger.warn(`[sticker] Conversion failed: ${err.message}`);
      await reply(formatError(`Sticker conversion failed.\n\n_${err.message}_`));
    }
  }
};
