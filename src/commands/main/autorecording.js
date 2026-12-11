const autoRecordingService = require('../../services/autoRecordingService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

module.exports = {
  name: 'autorecording',
  description: 'Enable, disable or check continuous background Auto Recording presence',
  category: 'automation',
  aliases: ['recordingauto', 'recordauto'],
  usage: '.autorecording [on | off | status]',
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

    // 1. Enable continuous Auto Recording
    if (subCmd === 'on' || subCmd === 'enable' || subCmd === '1') {
      if (!isSenderOwner) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Auto Recording settings.`);
      }

      autoRecordingService.setEnabled(true, sock);

      const msg = [
        '╭━━━〔 KHAN MD AUTO RECORDING 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        '┃ ⚡ *Status:* 🟢 ENABLED (ON)',
        '┃ 🔁 *Mode:* Continuous background presence',
        '┃ ⏱️ *Refresh:* Every 3.5s while online',
        '┃ 🎙️ *Indicator:* Real WhatsApp "recording audio"',
        '┃',
        '┃ ✅ Auto Recording is now running in the',
        '┃ background — it does not depend on',
        '┃ incoming messages and resumes on reconnect.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      return await reply(msg);
    }

    // 2. Disable Auto Recording
    if (subCmd === 'off' || subCmd === 'disable' || subCmd === '0') {
      if (!isSenderOwner) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Auto Recording settings.`);
      }

      autoRecordingService.setEnabled(false, sock);

      const msg = [
        '╭━━━〔 KHAN MD AUTO RECORDING 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        '┃ ⚡ *Status:* 🔴 DISABLED (OFF)',
        '┃',
        '┃ 🛑 Background recording presence has stopped.',
        '┃ Setting saved in database.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      return await reply(msg);
    }

    // 3. Status check (.autorecording status)
    const status = autoRecordingService.getStatus();
    const statusText = status.enabled ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)';
    const loopText = status.running ? '🟢 RUNNING' : '⚪ IDLE';

    const statusMsg = [
      '╭━━━〔 KHAN MD AUTO RECORDING 〕━━━╮',
      `┃ 👑 *Developer:* ${config.developerName}`,
      `┃ 🤖 *Bot:* ${config.botName}`,
      `┃ ⚡ *Auto Recording:* ${statusText}`,
      `┃ 🔁 *Background Loop:* ${loopText}`,
      `┃ ⏱️ *Refresh:* ${status.refreshIntervalMs / 1000}s interval`,
      `┃ 🎯 *Targets:* ${status.targets.length} chat(s)`,
      `┃ 📈 *Refreshes This Session:* ${status.tickCount}`,
      '┃',
      '┃ ✦ *.autorecording on*     - Enable continuously',
      '┃ ✦ *.autorecording off*    - Stop completely',
      '┃ ✦ *.autorecording status* - Check status',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
    ].join('\n');

    return await reply(statusMsg);
  }
};
