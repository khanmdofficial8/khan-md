const autoTypingService = require('../../services/autoTypingService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

module.exports = {
  name: 'autotyping',
  description: 'Enable, disable or check continuous background Auto Typing presence',
  category: 'automation',
  aliases: ['typingauto', 'typeauto'],
  usage: '.autotyping [on | off | status]',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { args, reply, sock } = context;
    const isSenderOwner = Boolean(
      context.isOwner ||
      context.isSenderOwner ||
      permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
      context.rawMessage?.key?.fromMe
    );

    const subCmd = (args[0] || '').toLowerCase().trim();

    // 1. Enable continuous Auto Typing
    if (subCmd === 'on' || subCmd === 'enable' || subCmd === '1') {
      if (!isSenderOwner) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Auto Typing settings.`);
      }

      autoTypingService.setEnabled(true, sock);

      const msg = [
        '╭━━━〔 KHAN MD AUTO TYPING 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        '┃ ⚡ *Status:* 🟢 ENABLED (ON)',
        '┃ 🔁 *Mode:* Continuous background presence',
        '┃ ⏱️ *Refresh:* Every 3.5s while online',
        '┃ 💬 *Indicator:* Real WhatsApp "typing..."',
        '┃',
        '┃ ✅ Auto Typing is now running in the',
        '┃ background — it does not depend on',
        '┃ incoming messages and resumes on reconnect.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      return await reply(msg);
    }

    // 2. Disable Auto Typing
    if (subCmd === 'off' || subCmd === 'disable' || subCmd === '0') {
      if (!isSenderOwner) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Auto Typing settings.`);
      }

      autoTypingService.setEnabled(false, sock);

      const msg = [
        '╭━━━〔 KHAN MD AUTO TYPING 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        '┃ ⚡ *Status:* 🔴 DISABLED (OFF)',
        '┃',
        '┃ 🛑 Background typing presence has stopped.',
        '┃ Setting saved in database.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      return await reply(msg);
    }

    // 3. Status check (.autotyping status)
    const status = autoTypingService.getStatus();
    const statusText = status.enabled ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)';
    const loopText = status.running ? '🟢 RUNNING' : '⚪ IDLE';

    const statusMsg = [
      '╭━━━〔 KHAN MD AUTO TYPING 〕━━━╮',
      `┃ 👑 *Developer:* ${config.developerName}`,
      `┃ 🤖 *Bot:* ${config.botName}`,
      `┃ ⚡ *Auto Typing:* ${statusText}`,
      `┃ 🔁 *Background Loop:* ${loopText}`,
      `┃ ⏱️ *Refresh:* ${status.refreshIntervalMs / 1000}s interval`,
      `┃ 🎯 *Targets:* ${status.targets.length} chat(s)`,
      `┃ 📈 *Refreshes This Session:* ${status.tickCount}`,
      '┃',
      '┃ ✦ *.autotyping on*     - Enable continuously',
      '┃ ✦ *.autotyping off*    - Stop completely',
      '┃ ✦ *.autotyping status* - Check status',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
    ].join('\n');

    return await reply(statusMsg);
  }
};
