const { formatCard, formatPermissionNotice } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'antilink',
  description: 'Manage automated detection and deletion of unauthorized links',
  category: 'security',
  isGroupOnly: true,
  aliases: ['protectlinks', 'linkfilter', 'antilinks'],
  usage: '.antilink on | off | status',
  permission: 'all',
  cooldown: 2,

  async execute({ args, from, isSenderAdmin, isSenderOwner, reply }) {
    const group = db.getGroup(from);
    const action = args[0]?.toLowerCase();

    if (action === 'status' || !action) {
      const isEnabled = Boolean(group.antilink);
      const lines = [
        `🛡️ *SYSTEM:* Anti-Link Protection`,
        `⚡ *Status:* ${isEnabled ? 'ENABLED (ON) 🟢' : 'DISABLED (OFF) 🔴'}`,
        `🔗 *Prohibited:* WhatsApp group invites, invite links & unauthorized URLs`,
        `👥 *Admin Bypass:* Active (Admins are exempt from link filtering)`,
        `⚠️ *Action:* Auto-delete link message & strike warning (4 strikes = Kick)`,
        '',
        `💡 *Usage:* *.antilink on* or *.antilink off*`
      ];
      return await reply(formatCard('ANTI-LINK STATUS', lines));
    }

    if (!isSenderAdmin && !isSenderOwner) {
      return await reply(formatPermissionNotice('Group Admin or Bot Owner'));
    }

    if (action === 'on') {
      db.updateGroup(from, g => {
        g.antilink = true;
      });
      const lines = [
        `🛡️ *Anti-Link Protection:* ENABLED 🟢`,
        `🔗 *Detection:* WhatsApp group invites (chat.whatsapp.com) & external links`,
        `⚖️ *Action:* Automatic deletion & disciplinary strikes (4 strikes = Kick)`
      ];
      return await reply(formatCard('SECURITY: ANTI-LINK', lines));
    }

    if (action === 'off') {
      db.updateGroup(from, g => {
        g.antilink = false;
      });
      const lines = [
        `🛡️ *Anti-Link Protection:* DISABLED 🔴`,
        `⚠️ *Enforcement:* Inactive. Links will be permitted in this group.`
      ];
      return await reply(formatCard('SECURITY: ANTI-LINK', lines));
    }

    await reply(formatCard('SECURITY: ANTI-LINK', [
      `❓ *Invalid Option:* "${args[0]}"`,
      `💡 *Valid Usage:*`,
      `> *.antilink on* — Enable link protection`,
      `> *.antilink off* — Disable link protection`,
      `> *.antilink status* — Check live link status`
    ]));
  }
};
