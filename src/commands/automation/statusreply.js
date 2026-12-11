const statusService = require('../../services/statusService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

const isOwner = (context) => Boolean(
  context.isOwner ||
  context.isSenderOwner ||
  permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
  context.rawMessage?.key?.fromMe
);

const MAX_REPLY_LENGTH = 300;

module.exports = {
  name: 'statusreply',
  description: 'Set the automatic reply text sent to new statuses',
  category: 'automation',
  aliases: ['statusautoreply'],
  usage: '.statusreply <text | off>',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { args, text, reply } = context;
    const input = (text || '').trim();
    const current = statusService.getStatusSummary().settings;

    if (!input || input.toLowerCase() === 'status') {
      return await reply([
        '╭━━━〔 💬 STATUS REPLY 〕━━━╮',
        `┃ 👑 *Developer:* ${config.developerName}`,
        `┃ 💬 *Reply Text:* ${current.replyText || '_not set_'}`,
        `┃ ⚡ *Auto Reply:* ${current.autoReply && current.replyText ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)'}`,
        '┃',
        `┃ ✦ ${config.prefix}statusreply Nice status!`,
        `┃ ✦ ${config.prefix}statusreply off`,
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━╯'
      ].join('\n'));
    }

    if (!isOwner(context)) {
      return await reply(`❌ Only the configured owner *${config.developerName}* can change Status Automation settings.`);
    }

    if (input.toLowerCase() === 'off') {
      await statusService.setFeature('autoReply', false);
      return await reply('🛑 *Auto Status Reply is now OFF.*');
    }

    if (input.length > MAX_REPLY_LENGTH) {
      return await reply(`❌ Reply text too long (${input.length}/${MAX_REPLY_LENGTH} characters).`);
    }

    await statusService.setReplyText(input);
    await statusService.setFeature('autoReply', true);
    return await reply(`✅ Auto status reply enabled:\n\n> ${input}`);
  }
};
