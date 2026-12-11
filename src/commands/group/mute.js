const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'mute',
  description: 'Close group chat so only administrators can send messages',
  category: 'group',
  isGroupOnly: true,
  aliases: ['closegroup', 'lockgroup'],
  usage: '.mute',
  permission: 'admin',
  cooldown: 3,

  async execute({ sock, from, reply }) {
    try {
      await sock.groupSettingUpdate(from, 'announcement');
      const lines = [
        `🔒 *Group has been MUTED.*`,
        `Only administrators can send messages now.`
      ];
      await reply(formatCard('GROUP LOCKED 🔒', lines));
    } catch (err) {
      await reply(formatError(`Failed to mute group: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
