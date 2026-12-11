const statusService = require('../../services/statusService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

const isOwner = (context) => Boolean(
  context.isOwner ||
  context.isSenderOwner ||
  permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
  context.rawMessage?.key?.fromMe
);

const onOff = (v) => (v ? '🟢 ON ' : '🔴 OFF');

const buildMessage = (title, headline) => {
  const summary = statusService.getStatusSummary();
  const s = summary.settings;
  return [
    `╭━━━〔 ${title} 〕━━━╮`,
    `┃ 👑 *Developer:* ${config.developerName}`,
    `┃ ⚡ *Master:* ${summary.activeCount}/${summary.total} ON`,
    '┃',
    `┃ ✦ *Auto View:*    ${onOff(s.autoView)}`,
    `┃ ✦ *Status Like:*  ${onOff(s.autoLike)} (${s.reactionEmoji || '❤️'})`,
    `┃ ✦ *Status Save:*  ${onOff(s.autoSave)}`,
    `┃ ✦ *Auto Reply:*   ${onOff(s.autoReply && Boolean(s.replyText))}`,
    '┃',
    `┃ ${headline}`,
    '┃',
    `┃ ✦ ${config.prefix}autostatus all  - Enable all`,
    `┃ ✦ ${config.prefix}autostatus off  - Disable all`,
    '╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
};

module.exports = {
  name: 'autostatus',
  description: 'Master control for all Status Automation features',
  category: 'automation',
  aliases: ['statusautomation'],
  usage: '.autostatus [all | on | off | status]',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { args, reply } = context;
    const subCmd = (args[0] || '').toLowerCase().trim();

    if (['all', 'on', 'enable'].includes(subCmd)) {
      if (!isOwner(context)) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Status Automation settings.`);
      }
      await statusService.setAll(true);
      const s = statusService.getStatus();
      const headline = s.replyText
        ? '✅ *All Status Automation features are now ACTIVE.*'
        : '✅ *Status Automation is now ACTIVE.*\n┃ ℹ️ Auto Reply needs text: *.statusreply <text>*';
      return await reply(buildMessage('👁️ STATUS AUTOMATION', headline));
    }

    if (['off', 'disable'].includes(subCmd)) {
      if (!isOwner(context)) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Status Automation settings.`);
      }
      await statusService.setAll(false);
      return await reply(buildMessage('👁️ STATUS AUTOMATION', '🛑 *All Status Automation features are now DISABLED.*'));
    }

    if (subCmd && subCmd !== 'status') {
      return await reply(`❌ Invalid option. Use *${config.prefix}autostatus all*, *${config.prefix}autostatus on* or *${config.prefix}autostatus off*.`);
    }

    return await reply(buildMessage('👁️ STATUS AUTOMATION', 'ℹ️ Use the options below to control all status features.'));
  }
};
