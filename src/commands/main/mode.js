const modeService = require('../../services/modeService');

module.exports = {
  name: 'mode',
  description: 'Check or switch bot command access mode (public or private)',
  category: 'main',
  aliases: ['botmode', 'modes'],
  usage: '.mode [public | private]',
  permission: 'all',
  cooldown: 2,

  async execute({ text, args, reply, pluginLoader, isPairedAccount, isSenderOwner, sessionId }) {
    const targetMode = (args[0] || text || '').toLowerCase().trim();

    if (targetMode === 'public') {
      if (!isPairedAccount && !isSenderOwner) return;
      const publicCmd = pluginLoader.getCommand('public');
      if (publicCmd) {
        return await publicCmd.execute({ reply, sessionId });
      }
    }

    if (targetMode === 'private') {
      if (!isPairedAccount && !isSenderOwner) return;
      const privateCmd = pluginLoader.getCommand('private');
      if (privateCmd) {
        return await privateCmd.execute({ reply, sessionId });
      }
    }

    // Default: display current mode status
    const current = modeService.getMode(sessionId);
    const isPub = current === 'public';
    const statusHeader = isPub ? '🌍 PUBLIC MODE (Everyone)' : '🔒 PRIVATE MODE (Paired Account Only)';

    const textMsg = [
      '╭━━〔 KHAN MD MODE 〕━━╮',
      `┃ 🛡️ Current Mode: ${statusHeader}`,
      '┃',
      '┃ ✦ *.public*  - Allow everyone to use commands',
      '┃ ✦ *.private* - Restrict commands to paired account only',
      '╰━━━━━━━━━━━━━━━━━━━━╯',
      'POWERED BY MOAZZAM'
    ].join('\n');

    await reply(textMsg);
  }
};
