const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'demote',
  description: 'Demote an administrator back to a standard participant',
  category: 'group',
  isGroupOnly: true,
  aliases: ['unadmin', 'dismiss'],
  usage: '.demote @user or reply to user message',
  permission: 'admin',
  cooldown: 3,

  async execute({ args, rawMessage, sock, from, reply }) {
    const quotedSender = rawMessage.message?.extendedTextMessage?.contextInfo?.participant;
    let targetJid = quotedSender;

    if (!targetJid && args[0]) {
      const cleanNum = args[0].replace(/[^0-9]/g, '');
      if (cleanNum) targetJid = `${cleanNum}@s.whatsapp.net`;
    }

    if (!targetJid) {
      return await reply(formatError('Please mention an admin or reply to their message to demote them!'));
    }

    try {
      await sock.groupParticipantsUpdate(from, [targetJid], 'demote');
      const lines = [
        `📉 *Demoted from Administrator:* @${targetJid.split('@')[0]}`,
        `Member is now a standard group participant.`
      ];
      await reply(formatCard('ADMIN DEMOTION', lines));
    } catch (err) {
      await reply(formatError(`Failed to demote user: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
