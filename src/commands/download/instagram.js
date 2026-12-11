const axios = require('axios');
const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'instagram',
  description: 'Download public Instagram reels, posts, and videos',
  category: 'download',
  aliases: ['ig', 'igdl', 'reels'],
  usage: '.instagram [reels_or_post_url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const url = (text || '').trim();
    if (!url || !url.includes('instagram.com')) {
      return await reply(formatError('Please provide a valid public Instagram post or reels link.\nExample: *.instagram https://www.instagram.com/reel/...*'));
    }

    try {
      const res = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        timeout: 12000
      });

      const html = String(res.data || '');
      const videoMatch = html.match(/<meta[^>]+property="og:video"[^>]+content="([^"]+)"/i) ||
                         html.match(/"video_url":"([^"]+)"/);
      const imageMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);

      const decodeHtml = (s) => s.replace(/&amp;/g, '&').replace(/\\u0026/g, '&').replace(/\\\//g, '/');

      if (videoMatch && videoMatch[1]) {
        const videoUrl = decodeHtml(videoMatch[1]);
        const caption = `╭━━━〔 INSTAGRAM MEDIA 〕━━━╮\n┃ 📸 *Source:* ${url}\n╰━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`;
        return await sock.sendMessage(from, {
          video: { url: videoUrl },
          caption,
          mimetype: 'video/mp4'
        }, { quoted: rawMessage });
      }

      if (imageMatch && imageMatch[1] && !imageMatch[1].includes('rsrc.php') && !imageMatch[1].includes('static.cdninstagram.com')) {
        const imgUrl = decodeHtml(imageMatch[1]);
        const caption = `╭━━━〔 INSTAGRAM MEDIA 〕━━━╮\n┃ 📸 *Source:* ${url}\n╰━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`;
        return await sock.sendMessage(from, {
          image: { url: imgUrl },
          caption
        }, { quoted: rawMessage });
      }

      return await reply(formatError('Instagram blocked direct extraction (login wall or private post). No media URL was returned by Instagram.'));
    } catch (err) {
      await reply(formatError(`Instagram download failed: ${err.message}`));
    }
  }
};
