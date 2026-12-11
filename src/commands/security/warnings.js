const { formatCard } = require('../../helpers/formatters');
const securityService = require('../../services/securityService');

module.exports = {
  name: 'warnings',
  description: 'Check active moderation strikes and violation history for yourself or a member',
  category: 'security',
  isGroupOnly: true,
  aliases: ['mywarnings', 'strikes', 'warnlist'],
  usage: '.warnings [@user or reply to user]',
  permission: 'all',
  cooldown: 2,

  async execute({ args, rawMessage, senderNumber, from, reply }) {
    const quotedSender = rawMessage.message?.extendedTextMessage?.contextInfo?.participant;
    let targetNumber = senderNumber;

    if (quotedSender) {
      targetNumber = quotedSender.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    } else if (args[0]) {
      const clean = args[0].replace(/[^0-9]/g, '');
      if (clean) targetNumber = clean;
    }

    const { count, history } = securityService.getWarnings(from, targetNumber);

    const lines = [
      `👤 *Member:* @${targetNumber}`,
      `⚠️ *Active Strikes:* ${count}/3 Warnings`,
      `🛡️ *Status:* ${count >= 3 ? 'CRITICAL RISK (Next violation = Kick) 🚨' : count === 2 ? 'High Risk ⚠️' : count === 1 ? 'Under Observation 👀' : 'Clean Standing ✅'}`
    ];

    if (Array.isArray(history) && history.length > 0) {
      lines.push('');
      lines.push(`📋 *Violation History:*`);
      history.slice(-3).forEach((item, idx) => {
        const timeStr = item.timestamp ? new Date(item.timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
        lines.push(`> ${idx + 1}. [${(item.category || 'violation').toUpperCase()}] ${item.reason || ''} ${timeStr ? `(${timeStr})` : ''}`);
      });
    }

    lines.push('');
    lines.push(`💡 *Threshold:* 4th strike results in automatic group removal.`);

    await reply(formatCard('MODERATION RECORD', lines));
  }
};
