const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'tagall',
  description: 'Mention all group members in an announcement',
  category: 'group',
  isGroupOnly: true,
  aliases: ['everyone', 'all'],
  usage: '.tagall [optional announcement message]',
  permission: 'admin',
  cooldown: 5,

  async execute({ text, groupMetadata, from, sock, rawMessage, reply }) {
    if (!groupMetadata || !groupMetadata.participants) {
      return await reply(formatError('Unable to fetch member list.'));
    }

    const participants = groupMetadata.participants;
    const mentions = participants.map(p => p.id);
    const notice = text ? text.trim() : 'Attention Everyone!';

    let msg = `╭━━━〔 📢 GROUP ANNOUNCEMENT 〕━━━╮\n`;
    msg += `┃ 💬 *Message:* ${notice}\n`;
    msg += `┃ 👥 *Total Members:* ${participants.length}\n`;
    msg += `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    participants.forEach((p, idx) => {
      msg += `${idx + 1}. @${p.id.split('@')[0]}\n`;
    });

    msg += `\n${config.branding}`;

    await sock.sendMessage(from, { text: msg, mentions }, { quoted: rawMessage });
  }
};
