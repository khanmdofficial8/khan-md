const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'setdesc',
  description: 'Update the group rules and description text',
  category: 'group',
  isGroupOnly: true,
  aliases: ['changedesc', 'setdescription'],
  usage: '.setdesc [new description]',
  permission: 'admin',
  cooldown: 4,

  async execute({ text, sock, from, reply }) {
    const newDesc = (text || '').trim();
    if (!newDesc) {
      return await reply(formatError('Please enter the new group description.\nExample: *.setdesc Welcome to the group! Be respectful and follow rules.*'));
    }

    try {
      await sock.groupUpdateDescription(from, newDesc);
      const lines = [
        `📝 *Group Description Updated:*`,
        `> ${newDesc}`
      ];
      await reply(formatCard('GROUP DESCRIPTION CHANGED', lines));
    } catch (err) {
      await reply(formatError(`Failed to update group description: ${err.message}. (Ensure bot is an Admin)`));
    }
  }
};
