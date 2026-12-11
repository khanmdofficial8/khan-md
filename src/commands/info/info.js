const os = require('os');
const process = require('process');
const { formatUptime, formatCard } = require('../../helpers/formatters');

module.exports = {
  name: 'info',
  description: 'View technical details and system environment of KHAN MD',
  category: 'info',
  aliases: ['botinfo', 'sysinfo'],
  usage: '.info',
  permission: 'all',
  cooldown: 3,

  async execute({ reply, config, pluginLoader }) {
    const memoryUsedMb = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2);
    const totalMemMb = (os.totalmem() / 1024 / 1024).toFixed(0);
    const freeMemMb = (os.freemem() / 1024 / 1024).toFixed(0);
    const registeredCommands = pluginLoader.getAllCommands().length;

    const lines = [
      `👑 *Developer:* ${config.developerName}`,
      `🤖 *Bot Name:* ${config.botName}`,
      `📦 *Version:* v${config.version}`,
      `🗂️ *Active Commands:* ${registeredCommands}`,
      `⏱️ *Uptime:* ${formatUptime(process.uptime())}`,
      `🟢 *Node.js:* ${process.version}`,
      `💻 *OS Platform:* ${os.type()} (${os.arch()})`,
      `🧠 *RAM Usage:* ${memoryUsedMb} MB / ${totalMemMb} MB (Free: ${freeMemMb} MB)`,
      `⚙️ *Prefix:* ${config.prefix}`,
      `🛡️ *Mode:* ${config.mode.toUpperCase()}`
    ];

    await reply(formatCard('SYSTEM INFO', lines));
  }
};
