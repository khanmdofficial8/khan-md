const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'hidetag',
  description: 'Send a message with invisible mentions to notify all members',
  category: 'group',
  isGroupOnly: true,
  aliases: ['htag', 'ghosttag'],
  usage: '.hidetag [message]',
  permission: 'admin',
  cooldown: 5,

  async execute({ text, groupMetadata, from, sock, rawMessage, reply }) {
    if (!text || text.trim().length === 0) {
      return await reply(formatError('Please provide a message to send with hidetag.\nExample: *.hidetag Important meeting tonight at 9 PM*'));
    }

    if (!groupMetadata || !groupMetadata.participants) {
      return await reply(formatError('Unable to fetch member list.'));
    }

    const mentions = groupMetadata.participants.map(p => p.id);
    const body = `╭━━━〔 🔔 NOTIFICATION 〕━━━╮\n┃\n┃ ${text.trim()}\n┃\n╰━━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`;

    await sock.sendMessage(from, { text: body, mentions }, { quoted: rawMessage });
  }
};
