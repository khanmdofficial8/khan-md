const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'invite',
  description: 'Send group invite link directly to a phone number',
  category: 'group',
  isGroupOnly: true,
  aliases: ['invitelink', 'sendinvite'],
  usage: '.invite [phone_number]',
  permission: 'admin',
  cooldown: 4,

  async execute({ args, sock, from, reply }) {
    if (!args[0]) {
      return await reply(formatError('Please provide the phone number with country code.\nExample: *.invite 923001234567*'));
    }

    const cleanNum = args[0].replace(/[^0-9]/g, '');
    const targetJid = `${cleanNum}@s.whatsapp.net`;

    try {
      const code = await sock.groupInviteCode(from);
      const inviteUrl = `https://chat.whatsapp.com/${code}`;

      await sock.sendMessage(targetJid, {
        text: `Hello! You have been invited to join our WhatsApp group:\n${inviteUrl}`
      });

      const lines = [
        `📩 *Invite Dispatched:* +${cleanNum}`,
        `🔗 *Invite Link:* ${inviteUrl}`
      ];
      await reply(formatCard('INVITE DELIVERED', lines));
    } catch (err) {
      await reply(formatError(`Failed to send invite: ${err.message}`));
    }
  }
};
