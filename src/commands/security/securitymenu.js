const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'securitymenu',
  description: 'Display all Group Security and Protection commands',
  category: 'security',
  aliases: ['protectmenu', 'modmenu'],
  usage: '.securitymenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('security', pluginLoader);
    await reply(text);
  }
};
