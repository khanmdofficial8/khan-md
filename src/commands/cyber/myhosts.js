/**
 * KHAN MD — My Hosted Websites Command
 * Developer: MOAZZAM
 * Command: .myhosts
 * Category: cyber
 * 
 * Displays the sender's active website, hosted filenames, file count, total storage, and 30-day expiration date
 */

const hostingService = require('../../services/hostingService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'myhosts',
  description: 'View your active hosted website, storage, files, and expiration date',
  category: 'cyber',
  aliases: ['myhost', 'mysites', 'hoststatus', 'mysite'],
  usage: '.myhosts',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, reply, senderNumber, messageInfo }) {
    try {
      const ownerNumber = senderNumber || messageInfo?.senderNumber;
      const site = hostingService.getUserSite(ownerNumber);
      const card = hostingService.formatMyHostsCard(site);
      return await reply(card);
    } catch (err) {
      logger.error(`[myhosts] Error: ${err.message}`);
      return await reply(`❌ *ERROR:* Failed to retrieve hosted websites: ${err.message}`);
    }
  }
};
