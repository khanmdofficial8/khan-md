const statusService = require('../../services/statusService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

const isOwner = (context) => Boolean(
  context.isOwner ||
  context.isSenderOwner ||
  permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
  context.rawMessage?.key?.fromMe
);

const EMOJI_RE = /\p{Extended_Pictographic}/u;

module.exports = {
  name: 'statusreact',
  description: 'Set the emoji used for automatic status reactions',
  category: 'automation',
  aliases: ['statusemoji'],
  usage: '.statusreact <emoji | off>',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { args, reply } = context;
    const arg = (args[0] || '').trim();

    const summary = statusService.getStatusSummary();
    const current = summary.settings;

    if (!arg || arg.toLowerCase() === 'status') {
      return await reply([
        '╭━━━〔 🎭 STATUS REACT 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        `┃ 🎭 *Emoji:* ${current.reactionEmoji || '❤️'}`,
        `┃ ⚡ *Status Like:* ${current.autoLike ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)'}`,
        '┃',
        `┃ ✦ ${config.prefix}statusreact 🔥   - Set reaction emoji`,
        `┃ ✦ ${config.prefix}statusreact off  - Disable reactions`,
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n'));
    }

    if (!isOwner(context)) {
      return await reply(`❌ Only the configured owner *${config.developerName}* can change Status Automation settings.`);
    }

    if (arg.toLowerCase() === 'off') {
      await statusService.setFeature('autoLike', false);
      return await reply('🛑 *Auto Status Reaction is now OFF.*');
    }

    if (!EMOJI_RE.test(arg)) {
      return await reply(`❌ *${arg}* is not a valid emoji. Example: *${config.prefix}statusreact 🔥*`);
    }

    await statusService.setReactionEmoji(arg);
    await statusService.setFeature('autoLike', true);
    return await reply(`✅ Status reaction emoji set to *${arg}* and *Status Like* is now ON.`);
  }
};
