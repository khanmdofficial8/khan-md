/**
 * KHAN MD — Cyber Menu Command
 * Developer: MOAZZAM
 * 
 * Displays the Cyber & Security category menu.
 */

const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'cybermenu',
  description: 'Display all Cyber and Link Analytics tools',
  category: 'cyber',
  aliases: ['cyber', 'cybertools'],
  usage: '.cybermenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const text = menuGenerator.generateCategoryMenu('cyber', pluginLoader);
    await reply(text);
  }
};
