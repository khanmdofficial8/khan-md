const { formatCard } = require('../../helpers/formatters');

module.exports = {
  name: 'dice',
  description: 'Roll a six-sided dice',
  category: 'fun',
  aliases: ['roll', 'rolldice'],
  usage: '.dice',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const diceFaces = ['⚀ 1', '⚁ 2', '⚂ 3', '⚃ 4', '⚄ 5', '⚅ 6'];
    const rolled = diceFaces[Math.floor(Math.random() * diceFaces.length)];

    const lines = [
      `🎲 *Rolling the dice...*`,
      '',
      `🎯 *You rolled:* **${rolled}**!`
    ];

    await reply(formatCard('DICE ROLL 🎲', lines));
  }
};
