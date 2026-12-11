const ghostService = require('../../services/ghostService');
const config = require('../../config/config');
const permissions = require('../../core/permissions');

const isOwner = (context) => Boolean(
  context.isOwner ||
  context.isSenderOwner ||
  permissions.isOwner(context.sender, config, context.sock?.user?.id) ||
  context.rawMessage?.key?.fromMe
);

const FEATURE = 'hideSeen';
const LABEL = 'HIDE SEEN';

const buildMessage = (headline, verified) => {
  const summary = ghostService.getStatusSummary();
  const state = summary.ghost[FEATURE];
  const serverLine = verified
    ? `┃ 📡 *Server:* read-receipts=${verified.readReceipts ?? '?'}`
    : `┃ 📡 *Server:* unchanged`;
  return [
    `╭━━━〔 🔒 ${LABEL} 〕━━━╮`,
    `┃ 👑 *Developer:* ${config.developerName}`,
    `┃ ⚡ *Status:* ${state ? '🟢 ENABLED (ON)' : '🔴 DISABLED (OFF)'}`,
    serverLine,
    `┃ 🔒 *Scope:* account-wide (phone included)`,
    `┃ ℹ️ *Note:* mutual — you also won't see others' receipts`,
    '┃',
    `┃ ${headline}`,
    '┃',
    `┃ ✦ ${config.prefix}hideseen on   - No read receipts`,
    `┃ ✦ ${config.prefix}hideseen off  - Normal receipts`,
    '╰━━━━━━━━━━━━━━━━━━━━━━━╯'
  ].join('\n');
};

module.exports = {
  name: 'hideseen',
  description: 'Hide read receipts / blue ticks (account-wide)',
  category: 'automation',
  aliases: [],
  usage: '.hideseen [on | off]',
  permission: 'all',
  cooldown: 2,

  async execute(context) {
    const { args, reply, sock } = context;
    const subCmd = (args[0] || '').toLowerCase().trim();

    if (['on', 'enable', '1'].includes(subCmd) || ['off', 'disable', '0'].includes(subCmd)) {
      if (!isOwner(context)) {
        return await reply(`❌ Only the configured owner *${config.developerName}* can change Ghost Mode settings.`);
      }
      const enabled = ['on', 'enable', '1'].includes(subCmd);
      let result;
      try {
        result = await ghostService.setFeature(FEATURE, enabled, sock);
      } catch (e) {
        return await reply(`❌ Hide Seen failed: ${e.message}`);
      }
      return await reply(buildMessage(enabled ? '✅ Read receipts are disabled on the account.' : 'ℹ️ Original read-receipt setting restored.', result.privacy));
    }

    return await reply(buildMessage('ℹ️ Use on/off to change this setting.'));
  }
};
