const axios = require('axios');
const { formatCard } = require('../../helpers/formatters');

const fallbackJokes = [
  "Why do programmers prefer dark mode? Because light attracts bugs!",
  "Why do Java developers wear glasses? Because they don't C#!",
  "There are 10 types of people in the world: those who understand binary, and those who don't.",
  "What is a programmer's favorite hangout spot? Foo Bar."
];

module.exports = {
  name: 'joke',
  description: 'Tell a random funny joke',
  category: 'fun',
  aliases: ['chutkula', 'haha'],
  usage: '.joke',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    let joke = '';
    try {
      const res = await axios.get('https://official-joke-api.appspot.com/random_joke', { timeout: 4000 });
      if (res.data && res.data.setup) {
        joke = `${res.data.setup}\n\n😂 *${res.data.punchline}*`;
      }
    } catch (e) {
      joke = fallbackJokes[Math.floor(Math.random() * fallbackJokes.length)];
    }

    const lines = [
      joke
    ];

    await reply(formatCard('RANDOM JOKE 😂', lines));
  }
};
