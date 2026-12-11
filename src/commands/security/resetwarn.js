const { formatCard, formatError, formatPermissionNotice } = require('../../helpers/formatters');
const securityService = require('../../services/securityService');

module.exports = {
  name: 'resetwarn',
  description: 'Reset and clear all moderation strikes and violation records for a member',
  category: 'security',
  isGroupOnly: true,
  aliases: ['clearwarn', 'unwarn', 'resetwarnings', 'clearstrikes'],
  usage: '.resetwarn @user or reply to user message',
  permission: 'all',
  cooldown: 2,

  async execute({ args, rawMessage, from, isSenderAdmin, isSenderOwner, reply }) {
    if (!isSenderAdmin && !isSenderOwner) {
      return await reply(formatPermissionNotice('Group Admin or Bot Owner'));
    }

    const quotedSender = rawMessage.message?.extendedTextMessage?.contextInfo?.participant;
    let targetNumber = null;

    if (quotedSender) {
      targetNumber = quotedSender.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    } else if (args[0]) {
      const clean = args[0].replace(/[^0-9]/g, '');
      if (clean) targetNumber = clean;
    }

    if (!targetNumber) {
      return await reply(formatError('Please mention a member (@user) or reply to their message to reset warnings!'));
    }

    securityService.resetWarnings(from, targetNumber);

    const lines = [
      `🛡️ *Warnings Reset:* @${targetNumber}`,
      `✨ *Active Strikes:* 0/3 (Record Cleared)`,
      `⚖️ *Disciplinary Action:* All violation history has been expunged.`,
      `👑 *Authorized by:* Admin/Owner`
    ];

    await reply(formatCard('STRIKES CLEARED', lines));
  }
};
