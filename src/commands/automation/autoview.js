const statusService = require('../../services/statusService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

const isOwner = (context) => Boolean(
  context.isOwner ||
  context.isSenderOwner ||
  permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
  context.rawMessage?.key?.fromMe
);

const FEATURE = 'autoView';
const LABEL = 'AUTO STATUS VIEW';

const buildMessage = (headline) => {
  const summary = statusService.getStatusSummary();
  const state = summary.settings[FEATURE];
  return [
    `╭━━━〔 👁️ ${LABEL} 〕━━━╮`,
    `┃ 👑 *Developer:* ${config.developerName}`,
    `┃ ⚡ *Status:* ${state ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)'}`,
    `┃ 👁️ *Automation:* ${summary.activeCount}/${summary.total} ON`,
    '┃',
    `┃ ${headline}`,
    '┃',
    `┃ ✦ ${config.prefix}autoview on   - View statuses`,
    `┃ ✦ ${config.prefix}autoview off  - Stop viewing`,
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
};

module.exports = {
  name: 'autoview',
  description: 'Automatically view incoming statuses',
  category: 'automation',
  aliases: ['statusview'],
  usage: '.autoview [on | off]',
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
      return await reply(buildMessage(enabled ? '✅ Incoming statuses will now be viewed automatically.' : 'ℹ️ Auto status view is now off.'));
    }

    return await reply(buildMessage('ℹ️ Use on/off to change this setting.'));
  }
};
