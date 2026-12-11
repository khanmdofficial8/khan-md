const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'promote',
  description: 'Promote a group participant to Group Administrator',
  category: 'group',
  isGroupOnly: true,
  aliases: ['admin', 'makeadmin'],
  usage: '.promote @user or reply to user message',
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
      return await reply(formatError('Please mention a user or reply to their message to promote them!'));
    }

    try {
      await sock.groupParticipantsUpdate(from, [targetJid], 'promote');
      const lines = [
        `⭐ *Promoted to Administrator:* @${targetJid.split('@')[0]}`,
        `👑 Congratulations on your new responsibilities!`
      ];
      await reply(formatCard('ADMIN PROMOTION', lines));
    } catch (err) {
      await reply(formatError(`Failed to promote user: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
