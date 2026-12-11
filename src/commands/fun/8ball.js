const { formatCard, formatError } = require('../../helpers/formatters');

const responses = [
  "It is certain.",
  "Without a doubt.",
  "You may rely on it.",
  "Yes, definitely.",
  "As I see it, yes.",
  "Most likely.",
  "Outlook good.",
  "Signs point to yes.",
  "Reply hazy, try again.",
  "Ask again later.",
  "Better not tell you now.",
  "Cannot predict now.",
  "Concentrate and ask again.",
  "Don't count on it.",
  "My reply is no.",
  "My sources say no.",
  "Outlook not so good.",
  "Very doubtful."
];

module.exports = {
  name: '8ball',
  description: 'Ask the mystic 8-ball any yes/no question about your future',
  category: 'fun',
  aliases: ['ball', 'oracle'],
  usage: '.8ball [your question]',
  permission: 'all',
  cooldown: 2,

  async execute({ text, reply }) {
    if (!text || text.trim().length === 0) {
      return await reply(formatError('Please ask a question!\nExample: *.8ball Will I achieve my goals this year?*'));
    }

    const answer = responses[Math.floor(Math.random() * responses.length)];

    const lines = [
      `❓ *Question:* "${text.trim()}"`,
      `🎱 *Magic 8-Ball:* *${answer}*`
    ];

    await reply(formatCard('MYSTIC 8-BALL', lines));
  }
};
