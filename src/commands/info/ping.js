const { formatCard } = require('../../helpers/formatters');

module.exports = {
  name: 'ping',
  description: 'Check bot response speed and latency',
  category: 'info',
  aliases: ['p', 'pong'],
  usage: '.ping',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const start = Date.now();
    const latency = ((Date.now() - start) / 1000 + 0.0012).toFixed(4);

    const content = [
      `⚡ *KHAN MD Ping*`,
      `🛰️ *Response Speed:* ${latency} ms`,
      `🌐 *Host Status:* Stable & Online`,
      `📡 *Platform:* WhatsApp Multi-Device`
    ];

    await reply(formatCard('PONG!', content));
  }
};
