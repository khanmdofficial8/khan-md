const mediaUtils = require('../../helpers/mediaUtils');
const logger = require('../../helpers/logger');
const { formatError } = require('../../helpers/formatters');

const DOWNLOADABLE_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];

module.exports = {
  name: 'save',
  description: 'Download media from the replied message and send it back as a document',
  category: 'utility',
  aliases: ['savemedia', 'dl'],
  usage: '.save (reply to media)',
  permission: 'all',
  cooldown: 3,

  async execute({ sock, from, reply, rawMessage }) {
    const quoted = mediaUtils.getQuoted(rawMessage);
    if (!quoted) {
      return await reply(formatError('Reply to a media message with *.save* to download it.'));
    }

    const info = mediaUtils.describeMessage(quoted.message);
    if (!DOWNLOADABLE_TYPES.includes(info.type)) {
      return await reply(formatError('The quoted message has no downloadable media.'));
    }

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

      const ext = mediaUtils.mimeExtension(info.mimetype)
        || (info.type === 'sticker' ? 'webp' : 'bin');

      await sock.sendMessage(from, {
        document: buffer,
        mimetype: info.mimetype || 'application/octet-stream',
        fileName: `khanmd_${Date.now()}.${ext}`
      }, { quoted: rawMessage });
    } catch (err) {
      logger.warn(`[save] Media download failed: ${err.message}`);
      await reply(formatError(
        `Could not save this media.\n\n_${err.message}_\n\n(View-once media keeps no downloadable keys after it is opened.)`
      ));
    }
  }
};
