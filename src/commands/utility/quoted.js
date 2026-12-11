const { getQuoted, describeMessage, formatBytes } = require('../../helpers/mediaUtils');
const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'quoted',
  description: 'Show full details of the replied message (sender, type, text, media metadata)',
  category: 'utility',
  aliases: ['qinfo', 'quoteinfo'],
  usage: '.quoted',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, rawMessage }) {
    const quoted = getQuoted(rawMessage);
    if (!quoted) {
      return await reply(formatError('Reply to a message with *.quoted* to inspect it.'));
    }

    const info = describeMessage(quoted.message);
    const text = info.text && info.text.length > 500
      ? `${info.text.slice(0, 500)}…`
      : info.text;

    const lines = [
      `👤 *Sender:* \`${quoted.participant || 'unknown'}\``,
      `🆔 *Message ID:* \`${quoted.stanzaId}\``,
      `📝 *Type:* ${info.type}`,
      text ? `💬 *Text:* ${text}` : null,
      info.mimetype ? `📎 *Mimetype:* ${info.mimetype}` : null,
      info.fileLength ? `📦 *Size:* ${formatBytes(info.fileLength)}` : null,
      info.seconds ? `⏱️ *Duration:* ${info.seconds}s` : null,
      info.mediaKeyName === 'stickerMessage' ? '🧩 *Sticker:* yes' : null,
      info.mediaKeyName === 'documentMessage' ? '📄 *Document:* yes' : null,
      info.isViewOnce ? '👁️ *View Once:* yes' : null,
      quoted.mentionedJid.length ? `📣 *Mentions:* ${quoted.mentionedJid.join(', ')}` : null
    ].filter(Boolean);

    await reply(formatCard('QUOTED MESSAGE', lines));
  }
};
