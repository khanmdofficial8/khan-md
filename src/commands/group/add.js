const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'add',
  description: 'Add a new member to the WhatsApp group via phone number',
  category: 'group',
  isGroupOnly: true,
  aliases: ['addmember', 'joinuser'],
  usage: '.add [phone_number_with_country_code]',
  permission: 'admin',
  cooldown: 4,

  async execute({ args, sock, from, reply }) {
    if (!args[0]) {
      return await reply(formatError('Please provide the phone number with country code.\nExample: *.add 923001234567*'));
    }

    const cleanNum = args[0].replace(/[^0-9]/g, '');
    const targetJid = `${cleanNum}@s.whatsapp.net`;

    try {
      await sock.groupParticipantsUpdate(from, [targetJid], 'add');
      const lines = [
        `✅ *User Added:* +${cleanNum}`,
        `👥 Welcome to the group!`
      ];
      await reply(formatCard('MEMBER ADDED', lines));
    } catch (err) {
      await reply(formatError(`Failed to add user: ${err.message}. If user has strict privacy, invite them using *.link*!`));
    }
  }
};
