const axios = require('axios');
const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'tiktok',
  description: 'Download public TikTok videos without watermark',
  category: 'download',
  aliases: ['tt', 'tiktokdl'],
  usage: '.tiktok [video_url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const url = (text || '').trim();
    if (!url || !url.includes('tiktok.com')) {
      return await reply(formatError('Please provide a valid public TikTok URL.\nExample: *.tiktok https://www.tiktok.com/@user/video/...*'));
    }

    try {
      const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`;
      const res = await axios.get(apiUrl, { timeout: 15000 });
      const data = res.data?.data;

      if (res.data?.code !== 0 || !data || !data.play) {
        return await reply(formatError(res.data?.msg || 'Could not retrieve TikTok video. The video may be private or unavailable.'));
      }

      const videoUrl = data.play.startsWith('http') ? data.play : `https://www.tikwm.com${data.play}`;
      const videoRes = await axios.get(videoUrl, {
        responseType: 'arraybuffer',
        timeout: 30000,
        maxContentLength: 50 * 1024 * 1024
      });

      const buffer = Buffer.from(videoRes.data);
      const caption = [
        '╭━━━〔 TIKTOK DOWNLOADER 〕━━━╮',
        `┃ 🎵 *Title:* ${(data.title || 'TikTok Video').slice(0, 120)}`,
        `┃ 👤 *Author:* ${data.author?.nickname || data.author?.unique_id || 'Unknown'}`,
        '╰━━━━━━━━━━━━━━━━━━━╯',
        '',
        config.branding
      ].join('\n');

      await sock.sendMessage(from, {
        video: buffer,
        caption,
        mimetype: 'video/mp4'
      }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(`TikTok download failed: ${err.message}`));
    }
  }
};
