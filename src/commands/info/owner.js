const config = require('../../config/config');

module.exports = {
  name: 'owner',
  description: 'Display official bot owner & developer contact information',
  category: 'info',
  aliases: ['creator', 'developer'],
  usage: '.owner',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const text = [
      `╭━━━〔 👑 OWNER CONTACT 〕━━━╮`,
      `┃ 👤 *Name:* ${config.developerName}`,
      `┃ 🤖 *Bot:* ${config.botName}`,
      `┃ 📱 *Number:* +${config.ownerNumbers[0] || '923447363056'}`,
      `┃ ⚡ *Status:* Active / Available`,
      `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n`,
      `${config.branding}`
    ].join('\n');

    await reply(text);
  }
};
