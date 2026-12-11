/**
 * KHAN MD - Utility Menu Command
 * Developer: MOAZZAM
 */

const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'utilitymenu',
  description: 'Display all Utility and Tools commands',
  category: 'utility',
  aliases: ['toolmenu', 'toolsmenu', 'utilmenu'],
  usage: '.utilitymenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('utility', pluginLoader);
    await reply(text);
  }
};
