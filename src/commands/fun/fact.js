const axios = require('axios');
const { formatCard } = require('../../helpers/formatters');

const fallbackFacts = [
  "Honey never spoils. Archaeologists have found pots of honey in ancient Egyptian tombs that are over 3,000 years old and still edible.",
  "Octopuses have three hearts and blue blood.",
  "Bananas are curved because they grow towards the sun against gravity.",
  "A day on Venus is longer than a year on Venus."
];

module.exports = {
  name: 'fact',
  description: 'Learn a fascinating, verified random fact',
  category: 'fun',
  aliases: ['randomfact', 'didyouknow'],
  usage: '.fact',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    let fact = fallbackFacts[Math.floor(Math.random() * fallbackFacts.length)];
    try {
      const res = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en', { timeout: 4000 });
      if (res.data && res.data.text) {
        fact = res.data.text;
      }
    } catch (e) {
      // Use fallback
    }

    const lines = [
      `💡 *Did you know?*`,
      `> ${fact}`
    ];

    await reply(formatCard('FASCINATING FACT', lines));
  }
};
