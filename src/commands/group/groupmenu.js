const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'groupmenu',
  description: 'Display all Group Management commands',
  category: 'group',
  aliases: ['gmenu', 'adminmenu'],
  usage: '.groupmenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('group', pluginLoader);
    await reply(text);
  }
};
