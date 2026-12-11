const autoReactService = require('../../services/autoReactService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

module.exports = {
  name: 'autoreact',
  description: 'Enable, disable or check global Auto React status',
  category: 'automation',
  aliases: ['reactauto', 'autoreaction'],
  usage: '.autoreact [on | off | status]',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { text, args, reply } = context;
    const isSenderOwner = Boolean(
      context.isOwner ||
      context.isSenderOwner ||
      permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
      context.rawMessage?.key?.fromMe
    );

    const subCmd = (args[0] || '').toLowerCase().trim();

    // 1. Enable Auto React globally
    if (subCmd === 'on' || subCmd === 'enable' || subCmd === '1') {
      if (!isSenderOwner) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Auto React settings.`);
      }

      autoReactService.setEnabled(true);

      const msg = [
        '╭━━━〔 KHAN MD AUTO REACT 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        '┃ ⚡ *Status:* 🟢 ENABLED (ON)',
        '┃ 🎯 *Scope:* All Messages & Chats',
        '┃',
        '┃ ✅ Global Auto React is now active!',
        '┃ Every eligible incoming message from',
        '┃ any person will receive a reaction.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      return await reply(msg);
    }

    // 2. Disable Auto React globally
    if (subCmd === 'off' || subCmd === 'disable' || subCmd === '0') {
      if (!isSenderOwner) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Auto React settings.`);
      }

      autoReactService.setEnabled(false);

      const msg = [
        '╭━━━〔 KHAN MD AUTO REACT 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        '┃ ⚡ *Status:* 🔴 DISABLED (OFF)',
        '┃',
        '┃ 🛑 Global Auto React has been disabled.',
        '┃ Automatic reactions have stopped.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n');

      return await reply(msg);
    }

    // 3. Status check or Help display (.autoreact status)
    const isEnabled = autoReactService.isEnabled();
    const statusText = isEnabled ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)';
    const emojiList = autoReactService.getAvailableEmojis().join(' ');

    const statusMsg = [
      '╭━━━〔 KHAN MD AUTO REACT 〕━━━╮',
      `┃ 👑 *Developer:* ${config.developerName}`,
      `┃ 🤖 *Bot:* ${config.botName}`,
      `┃ ⚡ *Auto React:* ${statusText}`,
      '┃ 🎭 *Reactions:*',
      `┃   ${emojiList}`,
      '┃',
      '┃ ✦ *.autoreact on*     - Enable globally',
      '┃ ✦ *.autoreact off*    - Disable globally',
      '┃ ✦ *.autoreact status* - Check status',
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
    ].join('\n');

    return await reply(statusMsg);
  }
};
