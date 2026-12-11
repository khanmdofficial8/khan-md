const modeService = require('../../services/modeService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'public',
  description: 'Enable Public Mode globally (everyone can use bot commands)',
  category: 'main',
  aliases: ['publicmode', 'modepublic'],
  usage: '.public',
  permission: 'owner',
  cooldown: 2,

  async execute({ reply, sessionId = null }) {
    modeService.setMode('public', sessionId);
    logger.info('[Command:public] PUBLIC MODE enabled successfully');

    const message = [
      '╭━━〔 KHAN MD 〕━━╮',
      '┃ 🌍 PUBLIC MODE',
      '┃',
      '┃ Status: ENABLED',
      '┃ Commands: Everyone',
      '╰━━━━━━━━━━━━━━━━╯',
      'POWERED BY MOAZZAM'
    ].join('\n');

    await reply(message);
  }
};
