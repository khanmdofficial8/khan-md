const mediaUtils = require('../../helpers/mediaUtils');
const stickerUtils = require('../../helpers/stickerUtils');
const logger = require('../../helpers/logger');
const { formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'take',
  description: 'Change sticker pack name and author of a replied sticker',
  category: 'utility',
  aliases: ['takepack', 'steal'],
  usage: '.take Pack Name | Author',
  permission: 'all',
  cooldown: 3,

  async execute({ sock, from, reply, rawMessage, text, config }) {
    const quoted = mediaUtils.getQuoted(rawMessage);
    if (!quoted) {
      return await reply(formatError('Reply to a sticker with *.take Pack Name | Author*.'));
    }

    const info = mediaUtils.describeMessage(quoted.message);
    if (info.type !== 'sticker') {
      return await reply(formatError('The quoted message is not a sticker.'));
    }

    const parts = String(text || '').split('|').map((s) => s.trim()).filter(Boolean);
    const packName = parts[0] || config.botName || 'KHAN MD';
    const author = parts[1] || config.developerName || 'MOAZZAM';

    try {
      const buffer = await mediaUtils.downloadMessage(sock, {
        key: {
          remoteJid: from,
          id: quoted.stanzaId,
          fromMe: false,
          participant: quoted.participant || undefined
        },
        message: quoted.message
      });

      const updated = stickerUtils.replaceStickerExif(buffer, { packName, author });
      await sock.sendMessage(from, { sticker: updated }, { quoted: rawMessage });
    } catch (err) {
      logger.warn(`[take] Sticker edit failed: ${err.message}`);
      await reply(formatError(`Could not modify this sticker.\n\n_${err.message}_`));
    }
  }
};
