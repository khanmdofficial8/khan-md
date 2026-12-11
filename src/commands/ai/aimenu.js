const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'aimenu',
  description: 'Display all Artificial Intelligence commands',
  category: 'ai',
  aliases: ['aihelp'],
  usage: '.aimenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('ai', pluginLoader);
    await reply(text);
  }
};
