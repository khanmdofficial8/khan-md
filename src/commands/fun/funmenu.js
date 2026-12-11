const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'funmenu',
  description: 'Display all Fun and Entertainment commands',
  category: 'fun',
  aliases: ['joymenu'],
  usage: '.funmenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('fun', pluginLoader);
    await reply(text);
  }
};
