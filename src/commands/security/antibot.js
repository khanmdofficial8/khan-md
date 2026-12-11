const { formatCard } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'antibot',
  description: 'Automatically detect and expel foreign unauthorized WhatsApp bots',
  category: 'security',
  isGroupOnly: true,
  aliases: ['nobots', 'kickbots'],
  usage: '.antibot [on/off]',
  permission: 'admin',
  cooldown: 3,

  async execute({ args, from, reply }) {
    const group = db.getGroup(from);
    let newState = !group.antibot;

    if (args[0]?.toLowerCase() === 'on') newState = true;
    if (args[0]?.toLowerCase() === 'off') newState = false;

    db.updateGroup(from, g => {
      g.antibot = newState;
    });

    const lines = [
      `🤖 *Anti-Bot Shield:* ${newState ? 'ACTIVATED ✅' : 'DEACTIVATED ❌'}`,
      `🚫 *Rule:* Any newly joined unverified bot will be kicked immediately`,
      `👑 *Authorized Bot:* KHAN MD (Powered by MOAZZAM)`
    ];

    await reply(formatCard('SECURITY: ANTI-BOT', lines));
  }
};
