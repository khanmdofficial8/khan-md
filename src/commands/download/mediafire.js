const axios = require('axios');
const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'mediafire',
  description: 'Extract direct download link and metadata for MediaFire files',
  category: 'download',
  aliases: ['mf', 'mfdl'],
  usage: '.mediafire [mediafire_file_url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const url = (text || '').trim();
    if (!url || !url.includes('mediafire.com')) {
      return await reply(formatError('Please enter a valid MediaFire download URL.\nExample: *.mediafire https://www.mediafire.com/file/...*'));
    }

    try {
      const res = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
        },
        timeout: 12000
      });

      const html = String(res.data || '');
      const dlMatch = html.match(/href="(https:\/\/download[^"]+)"[^>]*id="downloadButton"/i) ||
                      html.match(/id="downloadButton"[^>]*href="(https:\/\/download[^"]+)"/i);

      if (!dlMatch || !dlMatch[1]) {
        return await reply(formatError('Could not extract direct download link. The MediaFire file may be removed or protected.'));
      }

      const directUrl = dlMatch[1];
      const nameMatch = html.match(/<div class="dl-btn-label"[^>]*title="([^"]+)"/i);
      const sizeMatch = html.match(/Download\s*\(([^)]+)\)/i);
      const fileName = nameMatch ? nameMatch[1].trim() : directUrl.split('/').pop() || 'mediafire_file';
      const fileSize = sizeMatch ? sizeMatch[1].trim() : 'Unknown';

      const lines = [
        `🔥 *Hosting:* MediaFire`,
        `📄 *File:* ${fileName}`,
        `💾 *Size:* ${fileSize}`,
        `🔗 *Direct Download Link:*`,
        directUrl
      ];

      await reply(formatCard('MEDIAFIRE DIRECT DL 🔥', lines));
    } catch (err) {
      await reply(formatError(`MediaFire fetch failed: ${err.response?.status === 404 ? 'File not found (404).' : err.message}`));
    }
  }
};
