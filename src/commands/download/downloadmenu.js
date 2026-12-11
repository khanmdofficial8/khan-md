const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'downloadmenu',
  description: 'Display all Media Downloader commands',
  category: 'download',
  aliases: ['download', 'dlmenu', 'downmenu'],
  usage: '.downloadmenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('download', pluginLoader);
    await reply(text);
  }
};
