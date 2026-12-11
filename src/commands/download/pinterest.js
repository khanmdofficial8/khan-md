const axios = require('axios');
const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'pinterest',
  description: 'Search and download HD images and pins from Pinterest',
  category: 'download',
  aliases: ['pin', 'pindl'],
  usage: '.pinterest [search term or pin_url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a search query or Pinterest pin link.\nExample: *.pinterest anime wallpaper aesthetic*'));
    }

    try {
      const targetUrl = /^https?:\/\/.*pinterest\./i.test(query)
        ? query
        : `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`;

      const res = await axios.get(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
        },
        timeout: 12000
      });

      const imgs = res.data.match(/https:\/\/i\.pinimg\.com\/(?:originals|736x|564x)\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp)/g) || [];
      if (imgs.length === 0) {
        return await reply(formatError(`No downloadable Pinterest images found for "${query}".`));
      }

      const uniqueImgs = [...new Set(imgs)];
      const selectedUrl = uniqueImgs[Math.floor(Math.random() * Math.min(uniqueImgs.length, 5))];

      const caption = [
        '╭━━━〔 PINTEREST DOWNLOADER 📌 〕━━━╮',
        `┃ 🔍 *Query:* ${query}`,
        '╰━━━━━━━━━━━━━━━━━━━╯',
        '',
        config.branding
      ].join('\n');

      await sock.sendMessage(from, {
        image: { url: selectedUrl },
        caption
      }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(`Pinterest fetch failed: ${err.message}`));
    }
  }
};
