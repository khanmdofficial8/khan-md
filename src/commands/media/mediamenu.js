const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'mediamenu',
  description: 'Display all Media commands',
  category: 'media',
  aliases: ['mmmenu', 'media'],
  usage: '.mediamenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    await reply(menuGenerator.generateCategoryMenu('media', pluginLoader));
  }
};
