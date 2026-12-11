/**
 * KHAN MD — Advanced Custom Domain System
 * Developer: MOAZZAM
 * Command: .changedomain
 * 
 * Production-grade custom domain & Cloudflare Workers management:
 * - Create custom URL configurations with aliases (e.g. .changedomain create moazzam)
 * - Support legitimate redirects & transparent reverse-proxy content delivery
 * - Manage and list configured custom links
 * - Configure active domain and view Cloudflare Worker integration status
 * - Update or delete existing configurations
 * - Owner permission enforcement
 */

const customDomainService = require('../../services/customDomainService');
const { formatPermissionNotice } = require('../../helpers/formatters');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'changedomain',
  description: 'Manage custom domains, URL aliases, and Cloudflare Worker routing',
  category: 'cyber',
  aliases: ['customdomain', 'domain', 'cdomain'],
  usage: '.changedomain <create|bind|unbind|verify|list|delete|update|view|domains|setdomain|help>',
  permission: 'owner',
  cooldown: 2,

  async execute({ sock, args, reply, senderNumber, isOwner, isSenderOwner, isPairedAccount }) {
    // 1. Strict Owner Authentication
    const authorized = Boolean(isOwner || isSenderOwner || isPairedAccount);
    if (!authorized) {
      return await reply(formatPermissionNotice('Owner'));
    }

    // 2. Handle empty arguments
    if (!args || args.length === 0) {
      return await reply(customDomainService.formatHelpCard());
    }

    const sub = args[0].toLowerCase().trim();

    // 3. Subcommand: help
    if (sub === 'help') {
      return await reply(customDomainService.formatHelpCard());
    }

    // 4. Subcommand: list
    if (sub === 'list' || sub === 'all' || sub === 'links') {
      const list = customDomainService.listAliases(senderNumber);
      return await reply(customDomainService.formatListCard(list));
    }

    // 5. Subcommand: domains / domainlist / status
    if (sub === 'domains' || sub === 'domainlist' || sub === 'status') {
      const status = customDomainService.getDomainStatus();
      return await reply(customDomainService.formatDomainsCard(status));
    }

    // 6. Subcommand: setdomain
    if (sub === 'setdomain') {
      const domainInput = args[1] ? args[1].trim() : '';
      if (!domainInput) {
        return await reply('❌ *ERROR:* Please provide a valid domain name.\nExample: *.changedomain setdomain links.moazzam.com*');
      }

      const res = customDomainService.setActiveDomain(domainInput);
      if (!res.success) {
        return await reply(`❌ *ERROR:* ${res.error}`);
      }

      return await reply([
        '╭━━〔 KHAN MD — DOMAIN CONFIGURED 〕━━╮',
        '┃',
        `┃ ✅ *Active Domain Updated:* ${res.domain}`,
        '┃ Future custom links will be generated with this domain.',
        '┃',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
        '',
        '> KHAN MD',
        '> Developer: MOAZZAM'
      ].join('\n'));
    }

    // 7. Subcommand: create / add / new
    if (sub === 'create' || sub === 'add' || sub === 'new' || sub === 'set') {
      const aliasInput = args[1] ? args[1].trim() : '';
      if (!aliasInput) {
        return await reply('❌ *ERROR:* Please specify an alias for the custom link.\nExample: *.changedomain create moazzam https://github.com*');
      }

      const targetUrl = args[2] ? args[2].trim() : '';
      const mode = args[3] ? args[3].toLowerCase().trim() : 'redirect';

      const res = await customDomainService.createAlias(aliasInput, targetUrl, {
        mode,
        ownerNumber: senderNumber
      });

      if (!res.success) {
        return await reply(`❌ *ERROR:* ${res.error}`);
      }

      return await reply(customDomainService.formatCreatedCard(res.data));
    }

    // 8. Subcommand: delete / del / remove / rm
    if (sub === 'delete' || sub === 'del' || sub === 'remove' || sub === 'rm') {
      const aliasInput = args[1] ? args[1].trim() : '';
      if (!aliasInput) {
        return await reply('❌ *ERROR:* Please specify the alias to delete.\nExample: *.changedomain delete moazzam*');
      }

      const deleted = await customDomainService.deleteAlias(aliasInput);
      if (!deleted) {
        return await reply(`❌ *ERROR:* Custom alias *${aliasInput}* was not found or already deleted.`);
      }

      return await reply(customDomainService.formatDeletedCard(aliasInput.toLowerCase()));
    }

    // 9. Subcommand: update / edit / modify
    if (sub === 'update' || sub === 'edit' || sub === 'modify') {
      const aliasInput = args[1] ? args[1].trim() : '';
      const targetUrl = args[2] ? args[2].trim() : '';

      if (!aliasInput || !targetUrl) {
        return await reply('❌ *ERROR:* Invalid syntax for update.\nUsage: *.changedomain update <alias> <newDestinationUrl> [mode]*\nExample: *.changedomain update moazzam https://example.com*');
      }

      const mode = args[3] ? args[3].toLowerCase().trim() : null;
      const res = await customDomainService.updateAlias(aliasInput, targetUrl, { mode });

      if (!res.success) {
        return await reply(`❌ *ERROR:* ${res.error}`);
      }

      return await reply(customDomainService.formatUpdatedCard(res.data));
    }

    // 10. Subcommand: view / info / stats
    if (sub === 'view' || sub === 'info' || sub === 'stats') {
      const aliasInput = args[1] ? args[1].trim() : '';
      if (!aliasInput) {
        return await reply('❌ *ERROR:* Please specify an alias to view.\nExample: *.changedomain view moazzam*');
      }

      const item = customDomainService.getAlias(aliasInput);
      if (!item) {
        return await reply(`❌ *ERROR:* Custom alias *${aliasInput}* not found.`);
      }

      return await reply(customDomainService.formatViewCard(item));
    }

    // 11. Subcommand: bind / link (Bind custom hostname like shanks.dev)
    if (sub === 'bind' || sub === 'link') {
      const aliasInput = args[1] ? args[1].trim() : '';
      const domainInput = args[2] ? args[2].trim() : '';

      if (!aliasInput || !domainInput) {
        return await reply([
          '❌ *ERROR:* Invalid syntax for domain binding.',
          'Usage: *.changedomain bind <alias> <customDomain>*',
          'Example: *.changedomain bind shanks shanks.dev*',
          'Example: *.changedomain bind moazzam moazzam.dev*'
        ].join('\n'));
      }

      const res = await customDomainService.bindCustomDomain(aliasInput, domainInput, {
        senderNumber,
        isOwner
      });

      if (!res.success) {
        return await reply(`❌ *ERROR:* ${res.error}`);
      }

      return await reply(customDomainService.formatBoundCard(res.data, res.dnsCheck));
    }

    // 12. Subcommand: unbind / unlink (Remove custom hostname mapping)
    if (sub === 'unbind' || sub === 'unlink') {
      const aliasInput = args[1] ? args[1].trim() : '';
      if (!aliasInput) {
        return await reply('❌ *ERROR:* Please specify the alias to unbind.\nExample: *.changedomain unbind shanks*');
      }

      const res = await customDomainService.unbindCustomDomain(aliasInput, {
        senderNumber,
        isOwner
      });

      if (!res.success) {
        return await reply(`❌ *ERROR:* ${res.error}`);
      }

      return await reply(customDomainService.formatUnboundCard(aliasInput.toLowerCase(), res.unboundDomain));
    }

    // 13. Subcommand: verify / checkdns (Test DNS resolution & CNAME pointing)
    if (sub === 'verify' || sub === 'checkdns') {
      const domainInput = args[1] ? args[1].trim() : '';
      if (!domainInput) {
        return await reply('❌ *ERROR:* Please specify the domain to verify.\nExample: *.changedomain verify shanks.dev*');
      }

      const dnsResult = await customDomainService.verifyDomainDns(domainInput);
      return await reply(customDomainService.formatVerifyCard(domainInput, dnsResult));
    }

    // Fallback: If user ran `.changedomain <alias>` directly or unrecognized subcommand
    return await reply(`❌ *ERROR:* Unrecognized action "${sub}".\n\nUse *.changedomain help* to view the full command manual.`);
  }
};
