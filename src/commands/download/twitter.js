const axios = require('axios');
const { formatCard, formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'twitter',
  description: 'Download public Twitter / X tweet videos and images',
  category: 'download',
  aliases: ['x', 'xdl', 'tw'],
  usage: '.twitter [tweet_url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const url = (text || '').trim();
    if (!url || (!url.includes('twitter.com') && !url.includes('x.com'))) {
      return await reply(formatError('Please provide a valid Twitter / X post link.\nExample: *.twitter https://x.com/user/status/...*'));
    }

    try {
      const match = url.match(/(?:twitter\.com|x\.com)\/([^/?#]+)\/status\/(\d+)/i);
      if (!match) {
        return await reply(formatError('Invalid Twitter / X status URL format.'));
      }

      const apiUrl = `https://api.vxtwitter.com/${match[1]}/status/${match[2]}`;
      const res = await axios.get(apiUrl, { timeout: 12000 });
      const data = res.data;

      if (!data) {
        return await reply(formatError('Could not retrieve tweet data. The post may be private or deleted.'));
      }

      const mediaList = Array.isArray(data.media_extended) ? data.media_extended : [];
      if (mediaList.length === 0) {
        const lines = [
          `🐦 *Author:* ${data.user_name || match[1]} (@${data.user_screen_name || match[1]})`,
          `📝 *Tweet:* ${data.text || 'No text'}`,
          '',
          'ℹ️ _This tweet does not contain downloadable video or image media._'
        ];
        return await reply(formatCard('TWITTER / X MEDIA', lines));
      }

      const firstMedia = mediaList[0];
      const caption = [
        '╭━━━〔 TWITTER / X MEDIA 〕━━━╮',
        `┃ 🐦 *Author:* ${data.user_name || match[1]}`,
        `┃ 📝 *Text:* ${(data.text || '').slice(0, 140)}`,
        '╰━━━━━━━━━━━━━━━━━━━╯',
        '',
        config.branding
      ].join('\n');

      if (firstMedia.type === 'video' || firstMedia.type === 'gif') {
        await sock.sendMessage(from, {
          video: { url: firstMedia.url },
          caption,
          mimetype: 'video/mp4'
        }, { quoted: rawMessage });
      } else {
        await sock.sendMessage(from, {
          image: { url: firstMedia.url },
          caption
        }, { quoted: rawMessage });
      }
    } catch (err) {
      await reply(formatError(`Twitter / X download failed: ${err.response?.status === 404 ? 'Tweet not found or private.' : err.message}`));
    }
  }
};
