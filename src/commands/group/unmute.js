const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'unmute',
  description: 'Open group chat so all participants can send messages',
  category: 'group',
  isGroupOnly: true,
  aliases: ['opengroup', 'unlockgroup'],
  usage: '.unmute',
  permission: 'admin',
  cooldown: 3,

  async execute({ sock, from, reply }) {
    try {
      await sock.groupSettingUpdate(from, 'not_announcement');
      const lines = [
        `🔓 *Group has been UNMUTED.*`,
        `All participants can send messages freely.`
      ];
      await reply(formatCard('GROUP UNLOCKED 🔓', lines));
    } catch (err) {
      await reply(formatError(`Failed to unmute group: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
