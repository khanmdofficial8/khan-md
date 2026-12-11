const { formatCard } = require('../../helpers/formatters');

const dares = [
  "Send a voice note singing your favorite chorus loudly!",
  "Change your WhatsApp status to 'I love KHAN MD Bot' for 2 hours!",
  "Send a screenshot of your screen time or most used app right now!",
  "Type your whole name using only your nose and send it here!",
  "Tell a really bad joke in a voice note and laugh at it yourself!",
  "Send a message to your best friend saying 'We need to talk...' and wait 2 minutes before saying it was a dare!",
  "Send an unhinged voice note mimicking a robot for 10 seconds!"
];

module.exports = {
  name: 'dare',
  description: 'Get an exciting Dare challenge to perform',
  category: 'fun',
  aliases: ['d'],
  usage: '.dare',
  permission: 'all',
  cooldown: 2,

  async execute({ senderNumber, reply }) {
    const d = dares[Math.floor(Math.random() * dares.length)];

    const lines = [
      `🔥 *Dare Challenge for @${senderNumber}:*`,
      '',
      `👉 *"${d}"*`,
      '',
      `_No backing out! Do it now!_`
    ];

    await reply(formatCard('DARE CHALLENGE 😈', lines));
  }
};
