const { formatCard } = require('../../helpers/formatters');

const riddles = [
  { q: "What has keys, but no locks; space, but no room; and you can enter, but not go in?", a: "A keyboard!" },
  { q: "I speak without a mouth and hear without ears. I have no body, but I come alive with wind. What am I?", a: "An echo!" },
  { q: "What is full of holes but still holds water?", a: "A sponge!" },
  { q: "What gets wetter the more it dries?", a: "A towel!" },
  { q: "The more of this there is, the less you see. What is it?", a: "Darkness!" },
  { q: "What has a neck but no head?", a: "A bottle!" }
];

module.exports = {
  name: 'riddle',
  description: 'Try to solve a brain-twisting riddle',
  category: 'fun',
  aliases: ['paheli', 'puzzle'],
  usage: '.riddle',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const r = riddles[Math.floor(Math.random() * riddles.length)];

    const lines = [
      `🧩 *Riddle:*`,
      `"${r.q}"`,
      '',
      `||*Spoiler Answer:* ${r.a}||`
    ];

    await reply(formatCard('BRAIN RIDDLE', lines));
  }
};
