const process = require('process');
const { formatUptime, formatCard } = require('../../helpers/formatters');

module.exports = {
  name: 'alive',
  description: 'Check if KHAN MD is active, uptime, and system status',
  category: 'info',
  aliases: ['status', 'online'],
  usage: '.alive',
  permission: 'all',
  cooldown: 3,

  async execute({ reply, config }) {
    const uptimeStr = formatUptime(process.uptime());

    const lines = [
      `👑 *Developer:* ${config.developerName}`,
      `🤖 *Bot Name:* ${config.botName}`,
      `⚡ *Status:* Online & Operational`,
      `⏱️ *Uptime:* ${uptimeStr}`,
      `🔧 *Version:* v${config.version}`,
      `🚀 *Engine:* Baileys Multi-Device`
    ];

    await reply(formatCard(config.botName, lines));
  }
};
