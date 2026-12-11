const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'rate',
  description: 'Rate anything on a scale of 0 to 100%',
  category: 'fun',
  aliases: ['rating'],
  usage: '.rate [topic or user]',
  permission: 'all',
  cooldown: 2,

  async execute({ text, reply }) {
    if (!text || text.trim().length === 0) {
      return await reply(formatError('Please enter something to rate!\nExample: *.rate my coding skills* or *.rate @user*'));
    }

    const rating = Math.floor(Math.random() * 101);

    const lines = [
      `🎯 *Subject:* "${text.trim()}"`,
      `⭐ *Rating:* *${rating} / 100%*`,
      `📝 *Judgement:* ${rating > 80 ? 'Exceptional! 🌟' : rating > 50 ? 'Not bad at all! 👍' : 'Needs some serious improvement! 😅'}`
    ];

    await reply(formatCard('RATING MACHINE', lines));
  }
};
