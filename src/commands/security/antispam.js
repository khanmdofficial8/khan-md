const { formatCard, formatPermissionNotice } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'antispam',
  description: 'Manage automated spam detection, flooding rate-limits and message deletion',
  category: 'security',
  isGroupOnly: true,
  aliases: ['spamfilter', 'antispammer', 'spamblock'],
  usage: '.antispam on | off | status',
  permission: 'all',
  cooldown: 2,

  async execute({ args, from, isSenderAdmin, isSenderOwner, reply }) {
    const group = db.getGroup(from);
    const action = args[0]?.toLowerCase();

    if (action === 'status' || !action) {
      const isEnabled = Boolean(group.antispam);
      const lines = [
        `🛡️ *SYSTEM:* Anti-Spam & Anti-Flood`,
        `⚡ *Status:* ${isEnabled ? 'ENABLED (ON) 🟢' : 'DISABLED (OFF) 🔴'}`,
        `⏱️ *Flood Threshold:* 5 messages / 8 seconds`,
        `🔁 *Duplicate Threshold:* 3 identical messages / 15 seconds`,
        `⚠️ *Action:* Auto-delete spam burst & strike warning (4 strikes = Kick)`,
        '',
        `💡 *Usage:* *.antispam on* or *.antispam off*`
      ];
      return await reply(formatCard('ANTI-SPAM STATUS', lines));
    }

    if (!isSenderAdmin && !isSenderOwner) {
      return await reply(formatPermissionNotice('Group Admin or Bot Owner'));
    }

    if (action === 'on') {
      db.updateGroup(from, g => {
        g.antispam = true;
      });
      const lines = [
        `🛡️ *Anti-Spam Security:* ENABLED 🟢`,
        `⏱️ *Rate Limits:* 5 msgs/8s (Flood) & 3 identical/15s (Duplicate)`,
        `⚖️ *Action:* Automatic message deletion & cumulative warnings (4 strikes = Kick)`
      ];
      return await reply(formatCard('SECURITY: ANTI-SPAM', lines));
    }

    if (action === 'off') {
      db.updateGroup(from, g => {
        g.antispam = false;
      });
      const lines = [
        `🛡️ *Anti-Spam Security:* DISABLED 🔴`,
        `⚠️ *Enforcement:* Inactive. Fast messages or repeated text will not be filtered.`
      ];
      return await reply(formatCard('SECURITY: ANTI-SPAM', lines));
    }

    await reply(formatCard('SECURITY: ANTI-SPAM', [
      `❓ *Invalid Option:* "${args[0]}"`,
      `💡 *Valid Usage:*`,
      `> *.antispam on* — Enable anti-spam enforcement`,
      `> *.antispam off* — Disable anti-spam enforcement`,
      `> *.antispam status* — Check live spam status`
    ]));
  }
};
