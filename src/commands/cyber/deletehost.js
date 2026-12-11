/**
 * KHAN MD — Delete Hosted File or Site Command
 * Developer: MOAZZAM
 * Command: .deletehost
 * Category: cyber
 * 
 * Supports:
 * - Deleting a single hosted file: .deletehost <filename>
 * - Deleting entire website with confirmation: .deletehost all confirm
 */

const hostingService = require('../../services/hostingService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'deletehost',
  description: 'Delete a single hosted file or entire website',
  category: 'cyber',
  aliases: ['delhost', 'removehost', 'delwebsite'],
  usage: '.deletehost <filename|all> [confirm]',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, args, reply, senderNumber, messageInfo }) {
    try {
      const ownerNumber = senderNumber || messageInfo?.senderNumber;

      if (!args || args.length === 0) {
        return await reply([
          '╭━━〔 🗑️ KHAN MD — DELETE HOSTED RESOURCE 〕━━╮',
          '┃',
          '┃ 📌 *Usage:*',
          '┃ • *.deletehost <filename>* — Delete single file',
          '┃   _Example:_ *.deletehost style.css*',
          '┃',
          '┃ • *.deletehost all* — Delete entire website',
          '┃   _Releases quota for a fresh deployment_',
          '┃',
          '┃ 💡 Use *.myhosts* to inspect your active files.',
          '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
          '',
          '> KHAN MD',
          '> Developer: MOAZZAM'
        ].join('\n'));
      }

      const target = args[0].toLowerCase().trim();

      // Case 1: Delete Entire Website
      if (target === 'all' || target === 'site') {
        const confirmToken = args[1] ? args[1].toLowerCase().trim() : '';

        if (confirmToken !== 'confirm' && confirmToken !== 'yes' && confirmToken !== 'true') {
          return await reply([
            '⚠️ *CONFIRMATION REQUIRED*',
            '',
            'Deleting your website will permanently purge all HTML, CSS, and JS files from Cloudflare Edge and release your hosting quota.',
            '',
            'To confirm deletion, please run:',
            '*.deletehost all confirm*'
          ].join('\n'));
        }

        const delSiteRes = await hostingService.deleteSite(ownerNumber);
        if (!delSiteRes.success) {
          return await reply(`❌ *ERROR:* ${delSiteRes.error}`);
        }

        return await reply([
          '╭━━〔 KHAN MD — WEBSITE PURGED 〕━━╮',
          '┃',
          '┃ 🗑️ *Website Deleted Successfully!*',
          `┃ 🆔 *Site ID:* ${delSiteRes.siteId}`,
          '┃',
          '┃ ✅ All files purged from Cloudflare Edge KV/R2.',
          '┃ ✅ Your 3-file / 4 MB quota has been released.',
          '┃',
          '┃ 🚀 You can now host a new website anytime with *.hostfile*.',
          '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
          '',
          '> KHAN MD',
          '> Developer: MOAZZAM'
        ].join('\n'));
      }

      // Case 2: Delete Individual File
      const filename = args[0].trim();
      const delFileRes = await hostingService.deleteFile(ownerNumber, filename);

      if (!delFileRes.success) {
        return await reply(`❌ *ERROR:* ${delFileRes.error}`);
      }

      if (delFileRes.deletedSite) {
        return await reply([
          '╭━━〔 KHAN MD — FILE & SITE DELETED 〕━━╮',
          '┃',
          `┃ 🗑️ Deleted last remaining file: *${filename}*`,
          '┃ Since no files remain, the website has been closed.',
          '┃ Your hosting quota is now 100% free.',
          '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
          '',
          '> KHAN MD',
          '> Developer: MOAZZAM'
        ].join('\n'));
      }

      const remaining = delFileRes.site?.fileCount || 0;
      const sizeStr = hostingService.formatBytes(delFileRes.site?.totalSize || 0);

      return await reply([
        '╭━━〔 KHAN MD — FILE DELETED 〕━━╮',
        '┃',
        `┃ 🗑️ *Removed File:* ${filename}`,
        `┃ 📂 *Remaining Files:* ${remaining}/3`,
        `┃ 💾 *Storage in Use:* ${sizeStr} / 4 MB`,
        '┃',
        '┃ ✅ Changes are active immediately on Cloudflare Edge.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
        '',
        '> KHAN MD',
        '> Developer: MOAZZAM'
      ].join('\n'));

    } catch (err) {
      logger.error(`[deletehost] Error: ${err.message}`);
      return await reply(`❌ *ERROR:* Failed to delete hosted resource: ${err.message}`);
    }
  }
};
