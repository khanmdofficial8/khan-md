const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'musicmenu',
  description: 'Display all Music and Audio commands',
  category: 'music',
  aliases: ['audiomenu', 'songmenu'],
  usage: '.musicmenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('music', pluginLoader);
    await reply(text);
  }
};
