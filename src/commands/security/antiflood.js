const { formatCard } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'antiflood',
  description: 'Toggle anti-flood protection against rapid copy-paste message spammers',
  category: 'security',
  isGroupOnly: true,
  aliases: ['floodprotection'],
  usage: '.antiflood [on/off]',
  permission: 'admin',
  cooldown: 3,

  async execute({ args, from, reply }) {
    const group = db.getGroup(from);
    let newState = !group.antiflood;

    if (args[0]?.toLowerCase() === 'on') newState = true;
    if (args[0]?.toLowerCase() === 'off') newState = false;

    db.updateGroup(from, g => {
      g.antiflood = newState;
    });

    const lines = [
      `🛡️ *Anti-Flood Protection:* ${newState ? 'ACTIVATED ✅' : 'DEACTIVATED ❌'}`,
      `🌊 *Monitoring:* Bulk repetitive messages`,
      `⚖️ *Action:* Automatic temporary chat restriction`
    ];

    await reply(formatCard('SECURITY: ANTI-FLOOD', lines));
  }
};
