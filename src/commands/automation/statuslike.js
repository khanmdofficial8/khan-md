const statusService = require('../../services/statusService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

const isOwner = (context) => Boolean(
  context.isOwner ||
  context.isSenderOwner ||
  permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
  context.rawMessage?.key?.fromMe
);

const FEATURE = 'autoLike';
const LABEL = 'STATUS LIKE';

const buildMessage = (headline) => {
  const summary = statusService.getStatusSummary();
  const s = summary.settings;
  return [
    `╭━━━〔 ${s.reactionEmoji || '❤️'} ${LABEL} 〕━━━╮`,
    `┃ 👑 *Developer:* ${config.developerName}`,
    `┃ ⚡ *Status:* ${s.autoLike ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)'}`,
    `┃ 🎭 *Reaction:* ${s.reactionEmoji || '❤️'}`,
    `┃ 👁️ *Automation:* ${summary.activeCount}/${summary.total} ON`,
    '┃',
    `┃ ${headline}`,
    '┃',
    `┃ ✦ ${config.prefix}statuslike on   - React to statuses`,
    `┃ ✦ ${config.prefix}statuslike off  - Stop reacting`,
    `┃ ✦ ${config.prefix}statusreact <emoji>  - Change emoji`,
    '╰━━━━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
};

module.exports = {
  name: 'statuslike',
  description: 'Automatically react to incoming statuses',
  category: 'automation',
  aliases: [],
  usage: '.statuslike [on | off]',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { args, reply } = context;
    const subCmd = (args[0] || '').toLowerCase().trim();

    if (['on', 'enable', '1'].includes(subCmd) || ['off', 'disable', '0'].includes(subCmd)) {
      if (!isOwner(context)) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Status Automation settings.`);
      }
      const enabled = ['on', 'enable', '1'].includes(subCmd);
      await statusService.setFeature(FEATURE, enabled);
      return await reply(buildMessage(enabled ? `✅ Statuses will now receive a ${statusService.getStatus().reactionEmoji} reaction.` : 'ℹ️ Status reactions are now off.'));
    }

    return await reply(buildMessage('ℹ️ Use on/off to change this setting.'));
  }
};
