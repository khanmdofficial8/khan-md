/**
 * KHAN MD — Group ID Finder Command
 * Developer: MOAZZAM
 * 
 * Retrieves all WhatsApp groups in which the paired account participates.
 * Displays real Group Names and real WhatsApp Group JIDs (120363XXXXXXXXXX@g.us).
 * Features automatic pagination, alphabetical sorting, 30s cache, and owner-only protection.
 */

const groupFinderService = require('../../services/groupFinderService');
const { formatPermissionNotice } = require('../../helpers/formatters');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'groupid',
  description: 'Get all joined WhatsApp group names and JIDs',
  category: 'utility',
  aliases: ['groups', 'grouplist', 'allgroups', 'mygroups'],
  usage: '.groupid [page]',
  permission: 'owner',
  cooldown: 3,

  async execute({ sock, args, reply, from, sender, isGroup, isOwner, isSenderOwner, isPairedAccount }) {
    // 1. Strict Owner Authentication Guard
    const authorized = Boolean(isOwner || isSenderOwner || isPairedAccount);
    if (!authorized) {
      return await reply(formatPermissionNotice('Owner'));
    }

    // 2. Parse arguments (Page number, refresh flag, forced in-group flag)
    let requestedPage = 1;
    let forceRefresh = false;
    let forceHere = false;

    for (const arg of args) {
      const lower = arg.toLowerCase().trim();
      if (lower === 'refresh' || lower === '-r' || lower === '--refresh') {
        forceRefresh = true;
      } else if (lower === '--here' || lower === '-here' || lower === '-f' || lower === '--force') {
        forceHere = true;
      } else if (/^\d+$/.test(lower)) {
        requestedPage = parseInt(lower, 10);
      }
    }

    try {
      // 3. Fetch all groups from Baileys socket with cache & timeout guard
      const groups = await groupFinderService.fetchAllGroups(sock, { forceRefresh });

      // 4. Handle empty group list
      if (groups.length === 0) {
        const emptyMsg = groupFinderService.formatGroupList({ groups: [] });
        return await reply(emptyMsg);
      }

      // 5. Handle pagination validation
      const pageSize = 10;
      const totalPages = Math.ceil(groups.length / pageSize);

      if (requestedPage < 1 || requestedPage > totalPages) {
        const outOfRangeMsg = [
          '╭━━〔 KHAN MD 〕━━╮',
          '┃ 👥 GROUP INFORMATION',
          '┃',
          `┃ ⚠️ Page *${requestedPage}* does not exist.`,
          `┃ Available pages: *1* to *${totalPages}*`,
          '┃',
          `┃ Example: *.groupid 1*`,
          '╰━━━━━━━━━━━━━━━━╯',
          '⚡ POWERED BY MOAZZAM'
        ].join('\n');
        return await reply(outOfRangeMsg);
      }

      // 6. Format the page output
      const formattedOutput = groupFinderService.formatGroupList({
        groups,
        page: requestedPage,
        pageSize
      });

      // 7. Security: If triggered in a group chat without --here flag, route to private chat
      if (isGroup && !forceHere) {
        try {
          await sock.sendMessage(sender, { text: formattedOutput });
          const privacyNotice = [
            '╭━━〔 KHAN MD 〕━━╮',
            '┃ 🔒 PRIVACY NOTICE',
            '┃',
            '┃ Group list has been sent to your private chat',
            '┃ to prevent exposing Group JIDs to group members.',
            '┃',
            '┃ 💡 Tip: Send *.groupid* in private chat anytime.',
            '╰━━━━━━━━━━━━━━━━╯',
            '⚡ POWERED BY MOAZZAM'
          ].join('\n');
          return await reply(privacyNotice);
        } catch (dmErr) {
          logger.warn(`[Command:groupid] Failed to send private DM (${dmErr.message}), falling back to direct reply.`);
          // If sending DM fails (e.g. privacy settings), fall through to direct reply
        }
      }

      // 8. Direct reply (in private chat or when --here is specified)
      await reply(formattedOutput);
    } catch (err) {
      logger.error(`[Command:groupid] Error fetching groups: ${err.message}`, err);
      const errorMsg = [
        '╭━━〔 KHAN MD 〕━━╮',
        '┃ 👥 GROUP INFORMATION',
        '┃',
        '┃ ❌ Failed to retrieve WhatsApp groups.',
        `┃ Reason: ${err.message}`,
        '╰━━━━━━━━━━━━━━━━╯',
        '⚡ POWERED BY MOAZZAM'
      ].join('\n');
      await reply(errorMsg);
    }
  }
};
