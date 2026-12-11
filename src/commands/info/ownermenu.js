const config = require('../../config/config');
const modeService = require('../../services/modeService');

module.exports = {
  name: 'ownermenu',
  description: 'Display all Developer & Paired Account Owner controls',
  category: 'info',
  aliases: ['devmenu', 'mastermenu'],
  usage: '.ownermenu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const currentMode = modeService.getMode();
    const modeStatus = currentMode === 'public' ? '🌍 PUBLIC (Everyone)' : '🔒 PRIVATE (Paired Only)';

    const text = [
      '╭━━━〔 KHAN MD OWNER CONTROLS 〕━━━╮',
      `┃ 👑 *Developer:* ${config.developerName}`,
      `┃ 🤖 *Bot:* ${config.botName}`,
      `┃ 🛡️ *Access Mode:* ${modeStatus}`,
      '┃ ⚙️ *Prefix:* [ . ]',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '╭━━━〔 🛡️ ACCESS & MODES 〕━━━╮',
      '┃ ✦ *.public*   - Allow everyone to use commands',
      '┃ ✦ *.private*  - Restrict commands to paired account',
      '┃ ✦ *.mode*     - View current access mode',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '╭━━━〔 ⚡ AUTOMATION CONTROLS 〕━━━╮',
      '┃ ✦ *.autoreact on / off / status*',
      '┃ ✦ *.autotyping on / off / status*',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
      '',
      '💡 *Note:* Mode controls can only be changed by the paired WhatsApp account.',
      '',
      `${config.branding}`
    ].join('\n');

    await reply(text);
  }
};
