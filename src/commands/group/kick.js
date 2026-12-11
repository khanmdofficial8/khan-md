const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'kick',
  description: 'Remove a specified participant from the WhatsApp group',
  category: 'group',
  isGroupOnly: true,
  aliases: ['remove', 'banuser'],
  usage: '.kick @user or reply to user message',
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
      return await reply(formatError('Please mention a user or reply to their message to kick them!\nExample: *.kick @user*'));
    }

    try {
      await sock.groupParticipantsUpdate(from, [targetJid], 'remove');
      const lines = [
        `🚫 *Participant Removed:* @${targetJid.split('@')[0]}`,
        `🛡️ *Action Performed By:* Administrator`
      ];
      await reply(formatCard('MEMBER REMOVAL', lines));
    } catch (err) {
      await reply(formatError(`Failed to kick user: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
