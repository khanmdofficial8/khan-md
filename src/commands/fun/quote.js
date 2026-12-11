const axios = require('axios');
const { formatCard } = require('../../helpers/formatters');

const fallbackQuotes = [
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "It always seems impossible until it's done.", author: "Nelson Mandela" },
  { text: "Do what you can, with what you have, where you are.", author: "Theodore Roosevelt" },
  { text: "Success is not final, failure is not fatal: it is the courage to continue that counts.", author: "Winston Churchill" }
];

module.exports = {
  name: 'quote',
  description: 'Display an inspirational motivational quote',
  category: 'fun',
  aliases: ['motivation', 'wisdom'],
  usage: '.quote',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    let quote = fallbackQuotes[Math.floor(Math.random() * fallbackQuotes.length)];
    try {
      const res = await axios.get('https://api.quotable.io/random', { timeout: 4000 });
      if (res.data && res.data.content) {
        quote = { text: res.data.content, author: res.data.author };
      }
    } catch (e) {
      // Use fallback
    }

    const lines = [
      `“${quote.text}”`,
      '',
      `✍️ *— ${quote.author}*`
    ];

    await reply(formatCard('WORDS OF WISDOM', lines));
  }
};
