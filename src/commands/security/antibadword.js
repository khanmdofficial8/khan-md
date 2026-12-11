const { formatCard, formatPermissionNotice } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'antibadword',
  description: 'Manage automatic filtering of abusive or prohibited profanities',
  category: 'security',
  isGroupOnly: true,
  aliases: ['profanityfilter', 'badwords', 'antibad'],
  usage: '.antibadword on | off | status',
  permission: 'all',
  cooldown: 2,

  async execute({ args, from, isSenderAdmin, isSenderOwner, reply }) {
    const group = db.getGroup(from);
    const action = args[0]?.toLowerCase();

    if (action === 'status' || !action) {
      const isEnabled = Boolean(group.antibadword);
      const lines = [
        `🛡️ *SYSTEM:* Anti-Badword Filter`,
        `⚡ *Status:* ${isEnabled ? 'ENABLED (ON) 🟢' : 'DISABLED (OFF) 🔴'}`,
        `🚫 *Action:* Auto-delete message & strike warning (4 strikes = Kick)`,
        `📝 *Prohibited Words:* Default initial list active (mc, bc, tmkc, madarchod, gandu, etc.)`,
        `⚙️ *Custom Words:* ${(group.filterWords && group.filterWords.length) || 0} registered`,
        '',
        `💡 *Usage:* *.antibadword on* or *.antibadword off*`
      ];
      return await reply(formatCard('ANTI-BADWORD STATUS', lines));
    }

    if (!isSenderAdmin && !isSenderOwner) {
      return await reply(formatPermissionNotice('Group Admin or Bot Owner'));
    }

    if (action === 'on') {
      db.updateGroup(from, g => {
        g.antibadword = true;
      });
      const lines = [
        `🛡️ *Anti-Badword System:* ENABLED 🟢`,
        `🚫 *Enforcement:* Active across all group messages & media captions`,
        `⚖️ *Action:* Automatic message deletion & disciplinary warnings (4 strikes = Kick)`
      ];
      return await reply(formatCard('SECURITY: ANTI-BADWORD', lines));
    }

    if (action === 'off') {
      db.updateGroup(from, g => {
        g.antibadword = false;
      });
      const lines = [
        `🛡️ *Anti-Badword System:* DISABLED 🔴`,
        `⚠️ *Enforcement:* Inactive. Inappropriate language will not be automatically filtered.`
      ];
      return await reply(formatCard('SECURITY: ANTI-BADWORD', lines));
    }

    await reply(formatCard('SECURITY: ANTI-BADWORD', [
      `❓ *Invalid Option:* "${args[0]}"`,
      `💡 *Valid Usage:*`,
      `> *.antibadword on* — Enable badword filtering`,
      `> *.antibadword off* — Disable badword filtering`,
      `> *.antibadword status* — Check live filter status`
    ]));
  }
};
