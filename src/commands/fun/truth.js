const { formatCard } = require('../../helpers/formatters');

const truths = [
  "What is the most embarrassing thing in your web search history?",
  "What is a lie you told that nobody ever caught you on?",
  "If you had to trade lives with someone in this chat, who would it be?",
  "What is your biggest secret fear that you never tell anyone?",
  "Have you ever ghosted someone who didn't deserve it?",
  "What is the most childish thing you still do every day?",
  "Who was your first crush?",
  "What is one thing you would change about yourself if you could?"
];

module.exports = {
  name: 'truth',
  description: 'Get a juicy, revealing Truth question for the game',
  category: 'fun',
  aliases: ['t'],
  usage: '.truth',
  permission: 'all',
  cooldown: 2,

  async execute({ senderNumber, reply }) {
    const q = truths[Math.floor(Math.random() * truths.length)];

    const lines = [
      `🎯 *Truth Challenge for @${senderNumber}:*`,
      '',
      `👉 *"${q}"*`,
      '',
      `_Answer honestly in the chat!_`
    ];

    await reply(formatCard('TRUTH CHALLENGE 🤫', lines));
  }
};
