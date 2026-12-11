const modeService = require('../../services/modeService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'private',
  description: 'Enable Private Mode globally (only paired account can use commands)',
  category: 'main',
  aliases: ['privatemode', 'modeprivate'],
  usage: '.private',
  permission: 'owner',
  cooldown: 2,

  async execute({ reply, sessionId = null }) {
    modeService.setMode('private', sessionId);
    logger.info('[Command:private] PRIVATE MODE enabled successfully');

    const message = [
      '╭━━〔 KHAN MD 〕━━╮',
      '┃ 🔒 PRIVATE MODE',
      '┃',
      '┃ Status: ENABLED',
      '┃ Commands: Paired Account Only',
      '╰━━━━━━━━━━━━━━━━╯',
      'POWERED BY MOAZZAM'
    ].join('\n');

    await reply(message);
  }
};
