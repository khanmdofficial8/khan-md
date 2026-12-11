const menuGenerator = require('../../menus/menuGenerator');

module.exports = {
  name: 'automenu',
  description: 'Display all Automation commands (Ghost Mode & Status Automation)',
  category: 'automation',
  aliases: ['automationmenu'],
  usage: '.automenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, pluginLoader }) {
    const loader = pluginLoader || require('../../core/pluginLoader');
    const text = menuGenerator.generateAutomationMenu(loader);
    await reply(text);
  }
};
