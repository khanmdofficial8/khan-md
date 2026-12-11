const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'help',
  description: 'View usage instructions or detailed information about a specific command',
  category: 'info',
  aliases: ['commands', 'cmd'],
  usage: '.help [command_name]',
  permission: 'all',
  cooldown: 2,

  async execute({ args, reply, config, pluginLoader }) {
    const target = args[0]?.toLowerCase().trim();

    // If a specific command is queried
    if (target) {
      const plugin = pluginLoader.getCommand(target);
      if (!plugin) {
        return await reply(formatError(`Command *"${target}"* was not found. Type *${config.prefix}menu* to see available commands.`));
      }

      const lines = [
        `📌 *Command:* ${config.prefix}${plugin.name}`,
        `📝 *Description:* ${plugin.description}`,
        `🏷️ *Category:* ${plugin.category.toUpperCase()}`,
        `💡 *Usage:* ${plugin.usage}`,
        `🔄 *Aliases:* ${plugin.aliases.length > 0 ? plugin.aliases.map(a => `${config.prefix}${a}`).join(', ') : 'None'}`,
        `🛡️ *Permission:* ${plugin.permission.toUpperCase()}`,
        `⏳ *Cooldown:* ${plugin.cooldown} second(s)`,
        `👥 *Scope:* ${plugin.isGroupOnly ? 'Groups Only' : plugin.isPrivateOnly ? 'Private Only' : 'Everywhere'}`
      ];

      return await reply(formatCard(`COMMAND: ${plugin.name.toUpperCase()}`, lines));
    }

    // Default overview help
    const totalCmds = pluginLoader.getAllCommands().length;
    const lines = [
      `👋 Welcome to *${config.botName}* Help Desk!`,
      '',
      `• Use *${config.prefix}menu* to browse all *${totalCmds}* commands.`,
      `• Use *${config.prefix}help <command>* to get info about any command.`,
      `• Use *${config.prefix}ping* to check bot responsiveness.`,
      `• Use *${config.prefix}owner* to contact the developer.`,
      '',
      `Developed with ❤️ by *${config.developerName}*`
    ];

    await reply(formatCard('HELP CENTER', lines));
  }
};
