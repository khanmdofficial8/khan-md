const pairFlow = require('../../services/pairFlow');

module.exports = {
  name: 'pair',
  description: 'Link your own WhatsApp account to the bot using a phone pairing code',
  category: 'main',
  aliases: ['paircode', 'linkwa'],
  usage: '.pair',
  permission: 'all',
  isPrivateOnly: true,
  cooldown: 3,

  async execute({ from, senderNumber, reply }) {
    try {
      await pairFlow.start({ from, senderNumber, reply });
    } catch (err) {
      await reply(`❌ *Pairing Error*\n\n${err.message}`);
    }
  }
};
