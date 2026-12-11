const { formatCard, formatError } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'welcome',
  description: 'Enable, disable, or view status of automatic group welcome messages & stickers',
  category: 'security',
  isGroupOnly: true,
  aliases: ['welcomemsg', 'autowelcome_group'],
  usage: '.welcome [on/off]',
  permission: 'admin',
  cooldown: 3,

  async execute({ args, from, reply, config }) {
    const group = db.getGroup(from);
    const subCmd = args[0]?.toLowerCase().trim();

    // Show current status if no argument provided
    if (!subCmd) {
      const isEnabled = Boolean(group.welcome);
      const lines = [
        `👋 *Auto Welcome:* ${isEnabled ? 'ENABLED ✅' : 'DISABLED ❌'}`,
        `🎨 *Welcome Sticker:* Active (WebP)`,
        '',
        `📌 *Commands:*`,
        `• *${config.prefix}welcome on* — Enable welcome messages`,
        `• *${config.prefix}welcome off* — Disable welcome messages`
      ];
      return await reply(formatCard('WELCOME SYSTEM STATUS', lines));
    }

    if (subCmd !== 'on' && subCmd !== 'off') {
      return await reply(
        formatError(`Invalid option *"${args[0]}"*.\nUse *${config.prefix}welcome on*, *${config.prefix}welcome off*, or *${config.prefix}welcome* to check status.`)
      );
    }

    const newState = subCmd === 'on';
    db.updateGroup(from, g => {
      g.welcome = newState;
    });
    db.saveNow();

    const lines = [
      `👋 *Auto Welcome:* ${newState ? 'ENABLED ✅' : 'DISABLED ❌'}`,
      `🎨 *Welcome Sticker:* ${newState ? 'Active (WebP) ✅' : 'Paused ❌'}`,
      `💾 *Saved:* Persistent for this group`
    ];

    await reply(formatCard('WELCOME CONFIGURATION', lines));
  }
};
