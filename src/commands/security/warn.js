const { formatCard, formatError, formatPermissionNotice } = require('../../helpers/formatters');
const securityService = require('../../services/securityService');

module.exports = {
  name: 'warn',
  description: 'Issue an official moderation strike to a member (4 strikes = Kick)',
  category: 'security',
  isGroupOnly: true,
  aliases: ['strike', 'givewarning'],
  usage: '.warn @user or reply to user message [reason]',
  permission: 'all',
  cooldown: 2,

  async execute({ args, text, rawMessage, sock, from, isSenderAdmin, isSenderOwner, isBotAdminUser, reply }) {
    if (!isSenderAdmin && !isSenderOwner) {
      return await reply(formatPermissionNotice('Group Admin or Bot Owner'));
    }

    const quotedSender = rawMessage.message?.extendedTextMessage?.contextInfo?.participant;
    let targetJid = quotedSender;

    if (!targetJid && args[0]) {
      const cleanNum = args[0].replace(/[^0-9]/g, '');
      if (cleanNum) targetJid = `${cleanNum}@s.whatsapp.net`;
    }

    if (!targetJid) {
      return await reply(formatError('Please mention a member (@user) or reply to their message to issue a warning!'));
    }

    const cleanNumber = targetJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    const reason = text ? text.replace(args[0] || '', '').trim() || 'Violating group rules' : 'Violating group rules';

    const warningRecord = securityService.addWarning(from, cleanNumber, {
      category: 'manual',
      reason,
      messageId: rawMessage.key?.id
    });

    const currentWarns = warningRecord.count;

    const lines = [
      `⚠️ *WARNING ISSUED TO:* @${cleanNumber}`,
      `📌 *Reason:* ${reason}`,
      `📊 *Total Strikes:* ${currentWarns}/3`
    ];

    if (currentWarns >= 4) {
      lines.push('');
      lines.push(`🚨 *Threshold Exceeded (4/3):* Removing participant from group...`);

      let liveIsBotAdmin = isBotAdminUser;
      let freshParticipants = [];
      try {
        if (typeof sock.groupMetadata === 'function') {
          const freshMeta = await sock.groupMetadata(from);
          if (freshMeta && Array.isArray(freshMeta.participants)) {
            freshParticipants = freshMeta.participants;
            const { isBotAdmin } = require('../../core/permissions');
            const botJid = sock.user?.id || '';
            liveIsBotAdmin = isBotAdmin(freshParticipants, botJid, sock);
          }
        }
      } catch (e) {}

      if (liveIsBotAdmin) {
        const candidateJids = securityService.findParticipantJids(freshParticipants, targetJid, cleanNumber);
        const removeRes = await securityService.removeParticipant(sock, from, candidateJids);
        if (removeRes.success) {
          securityService.resetWarnings(from, cleanNumber);
          lines.push(`✅ *Action:* Participant successfully removed.`);
        } else {
          lines.push(`⚠️ *Action:* Removal failed (${removeRes.error || 'Permission error'}).`);
        }
      } else {
        lines.push(`⚠️ *Notice:* Bot requires Group Admin privileges to remove participants automatically.`);
      }
    } else {
      lines.push('');
      lines.push(`_(4th violation will trigger automated removal)_`);
    }

    await reply(formatCard('MODERATION STRIKE', lines));
  }
};
