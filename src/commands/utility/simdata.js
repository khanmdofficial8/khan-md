/**
 * KHAN MD — SIM Data & Network Lookup Command
 * Developer: MOAZZAM
 * 
 * Fetches supported SIM/network information for a phone number
 * via the configured public API, stripping any sensitive personal details.
 */

const simService = require('../../services/simService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'simdata',
  description: 'Lookup supported SIM and network information for a phone number',
  category: 'utility',
  aliases: ['sim', 'siminfo', 'numberinfo'],
  usage: '.simdata <number>',
  permission: 'all',
  cooldown: 3,

  async execute({ args, text, reply, senderNumber }) {
    const rawInput = (text || (Array.isArray(args) ? args.join(' ') : '') || '').trim();

    // 1. Input Validation
    const validation = simService.validateNumber(rawInput);
    if (!validation.valid) {
      return await reply(simService.formatInvalidInputCard(validation.message));
    }

    const targetNumber = validation.number;

    // 2. Perform API request with deduplication and error handling
    try {
      const result = await simService.lookupSim(targetNumber, { sender: senderNumber });

      if (result.duplicate) {
        return await reply(simService.formatDuplicateCard(targetNumber));
      }

      if (!result.found) {
        return await reply(simService.formatNotFoundCard(targetNumber));
      }

      // 3. Format output with complete records
      const responseCard = simService.formatSimDataCard({
        records: result.records,
        mobile: result.mobile,
        network: result.network,
        count: result.count
      });

      return await reply(responseCard);
    } catch (err) {
      logger.error(`[simdata] Error during SIM lookup: ${err.message}`, err);

      let userMsg = 'Failed to fetch SIM data. Please try again later.';
      if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
        userMsg = 'Request timed out. The SIM server took too long to respond.';
      } else if (err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED') {
        userMsg = 'Network connection failed. Unable to reach SIM server.';
      } else if (err.message) {
        userMsg = err.message;
      }

      return await reply(simService.formatErrorCard(userMsg));
    }
  }
};
