const { formatCard } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'goodbye',
  description: 'Toggle automatic farewell messages when members leave or are removed',
  category: 'security',
  isGroupOnly: true,
  aliases: ['leavemsg', 'farewell'],
  usage: '.goodbye [on/off]',
  permission: 'admin',
  cooldown: 3,

  async execute({ args, from, reply }) {
    const group = db.getGroup(from);
    let newState = !group.goodbye;

    if (args[0]?.toLowerCase() === 'on') newState = true;
    if (args[0]?.toLowerCase() === 'off') newState = false;

    db.updateGroup(from, g => {
      g.goodbye = newState;
    });

    const lines = [
      `👋 *Goodbye Farewell:* ${newState ? 'ENABLED ✅' : 'DISABLED ❌'}`,
      `💬 Custom goodbye messages can be configured via *.setgoodbye*`
    ];

    await reply(formatCard('FAREWELL CONFIGURATION', lines));
  }
};
