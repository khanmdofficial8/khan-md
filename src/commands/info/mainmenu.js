const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'mainmenu',
  description: 'Display the Main Menu category (currently empty)',
  category: 'info',
  aliases: ['mm'],
  usage: '.mainmenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('main', pluginLoader);
    await reply(text);
  }
};
