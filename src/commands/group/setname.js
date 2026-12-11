const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'setname',
  description: 'Update the group subject title',
  category: 'group',
  isGroupOnly: true,
  aliases: ['changename', 'setsubject'],
  usage: '.setname [new group name]',
  permission: 'admin',
  cooldown: 4,

  async execute({ text, sock, from, reply }) {
    const newName = (text || '').trim();
    if (!newName) {
      return await reply(formatError('Please enter the new group subject title.\nExample: *.setname KHAN MD Community*'));
    }

    try {
      await sock.groupUpdateSubject(from, newName);
      const lines = [
        `✏️ *Group Subject Updated:*`,
        `> **${newName}**`
      ];
      await reply(formatCard('GROUP NAME CHANGED', lines));
    } catch (err) {
      await reply(formatError(`Failed to update group name: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
