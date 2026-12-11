const { formatCard } = require('../../helpers/formatters');

module.exports = {
  name: 'ship',
  description: 'Calculate love compatibility percentage between two people',
  category: 'fun',
  aliases: ['love', 'match'],
  usage: '.ship @user or .ship Name1 & Name2',
  permission: 'all',
  cooldown: 2,

  async execute({ text, senderNumber, reply }) {
    let name1 = `@${senderNumber}`;
    let name2 = text ? text.trim() : 'Someone special';

    if (text && text.includes('&')) {
      const parts = text.split('&');
      name1 = parts[0].trim();
      name2 = parts[1].trim();
    }

    // Deterministic or pseudorandom percentage
    const percent = Math.floor(Math.random() * 60) + 40; // 40-100%
    let bar = '';
    const filled = Math.floor(percent / 10);
    for (let i = 0; i < 10; i++) {
      bar += i < filled ? '❤️' : '🤍';
    }

    let verdict = 'A heavenly match made for greatness! ✨';
    if (percent < 60) verdict = 'A complicated love story with great potential! ⚡';
    else if (percent > 85) verdict = 'True soulmates forever bonded! 💍';

    const lines = [
      `💘 *Pair:* ${name1} × ${name2}`,
      `📊 *Compatibility:* ${percent}%`,
      `[ ${bar} ]`,
      '',
      `💌 *Verdict:* ${verdict}`
    ];

    await reply(formatCard('LOVE COMPATIBILITY SHIP', lines));
  }
};
