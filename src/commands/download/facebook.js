const axios = require('axios');
const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'facebook',
  description: 'Download public Facebook videos and watch links',
  category: 'download',
  aliases: ['fb', 'fbdl'],
  usage: '.facebook [fb_video_url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const url = (text || '').trim();
    if (!url || (!url.includes('facebook.com') && !url.includes('fb.watch'))) {
      return await reply(formatError('Please provide a valid Facebook video link.\nExample: *.facebook https://fb.watch/...*'));
    }

    try {
      const res = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml'
        },
        timeout: 12000
      });

      const html = String(res.data || '');
      const decodeUrl = (s) => s.replace(/&amp;/g, '&').replace(/\\u0025/g, '%').replace(/\\\//g, '/');

      const hdMatch = html.match(/"browser_native_hd_url":"([^"]+)"/) || html.match(/hd_src:"([^"]+)"/);
      const sdMatch = html.match(/"browser_native_sd_url":"([^"]+)"/) || html.match(/sd_src:"([^"]+)"/) || html.match(/<meta[^>]+property="og:video"[^>]+content="([^"]+)"/i);

      const videoUrl = hdMatch?.[1] ? decodeUrl(hdMatch[1]) : (sdMatch?.[1] ? decodeUrl(sdMatch[1]) : null);
      if (!videoUrl) {
        return await reply(formatError('Could not extract a public video stream from this Facebook URL. The video may be private or require login.'));
      }

      const caption = `╭━━━〔 FACEBOOK VIDEO 〕━━━╮\n┃ 🌐 *Quality:* ${hdMatch ? 'HD' : 'SD'}\n╰━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`;
      await sock.sendMessage(from, {
        video: { url: videoUrl },
        caption,
        mimetype: 'video/mp4'
      }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(`Facebook download failed: ${err.message}`));
    }
  }
};
