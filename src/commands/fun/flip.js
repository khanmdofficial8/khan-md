const { formatCard } = require('../../helpers/formatters');

module.exports = {
  name: 'flip',
  description: 'Toss a fair coin for Heads or Tails',
  category: 'fun',
  aliases: ['cointoss', 'toss'],
  usage: '.flip',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const isHeads = Math.random() < 0.5;
    const outcome = isHeads ? 'HEADS 🪙' : 'TAILS 🪙';

    const lines = [
      `🪙 *The coin spins through the air...*`,
      '',
      `🎉 *Result:* **${outcome}**!`
    ];

    await reply(formatCard('COIN TOSS', lines));
  }
};
