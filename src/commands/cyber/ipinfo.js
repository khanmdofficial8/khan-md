/**
 * KHAN MD — IP Intelligence & OSINT Command
 * Developer: MOAZZAM
 * Command: .ipinfo
 * Category: cyber
 * 
 * Production-grade IP intelligence & OSINT lookup:
 * - Public IPv4 & IPv6 resolution
 * - Autonomous system (ASN), ISP, and Organization details
 * - Geolocation (Country, Region, City, Coordinates, Postal Code, Timezone)
 * - Security detection: VPN, Proxy, Tor Exit Node, Hosting / Datacenter, Mobile
 * - Input validation & rejection of private/loopback/reserved ranges
 * - Resilient error handling (never crashes WhatsApp socket)
 */

const ipinfoService = require('../../services/ipinfoService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'ipinfo',
  description: 'Lookup public IP intelligence, geolocation, and security details',
  category: 'cyber',
  aliases: ['ip', 'geoip', 'iplookup', 'ipcheck'],
  usage: '.ipinfo <IP Address>',
  permission: 'all',
  cooldown: 3,

  async execute({ sock, args, reply, messageInfo }) {
    try {
      // 1. Missing argument handler
      if (!args || args.length === 0) {
        return await reply(ipinfoService.formatUsageCard());
      }

      const rawIp = args[0].trim();

      // 2. Help subcommand handler
      if (rawIp.toLowerCase() === 'help') {
        return await reply(ipinfoService.formatUsageCard());
      }

      // 3. Pre-flight input validation
      const check = ipinfoService.validateIp(rawIp);
      if (!check.valid) {
        return await reply(`❌ *ERROR:* ${check.error}`);
      }

      // 4. Perform Intelligence Lookup
      const result = await ipinfoService.lookupIp(rawIp);
      if (!result.success) {
        return await reply(`❌ *ERROR:* ${result.error}`);
      }

      // 5. Format & deliver Cyber OSINT response card
      const card = ipinfoService.formatIpIntelligenceCard(result.data);
      return await reply(card);

    } catch (err) {
      logger.error(`[ipinfo] Unexpected error during lookup for "${args?.[0]}": ${err.message}`);
      return await reply(`❌ *ERROR:* An unexpected error occurred while processing the IP intelligence request: ${err.message}`);
    }
  }
};
