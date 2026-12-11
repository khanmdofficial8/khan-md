const { formatError } = require('../../helpers/formatters');
const { searchPhotos, downloadPhotos } = require('../../helpers/imageSearchUtils');
const config = require('../../config/config');

module.exports = {
  name: 'photo',
  description: 'Search and download real photos for a query',
  category: 'media',
  aliases: ['photos', 'photohd', 'photoSearch'],
  usage: '.photo [search term] (e.g. .photo dubai skyline sunset)',
  permission: 'all',
  cooldown: 5,

  async execute({ text, sock, from, rawMessage, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter what you want to search photos for.\nExample: *.photo dubai skyline sunset*'));
    }
    if (query.length > 300) {
      return await reply(formatError('That search query is too long. Keep it under 300 characters.'));
    }
    if (!/[\p{L}\p{N}]{2}/u.test(query)) {
      return await reply(formatError('The search query does not contain enough text to search with.'));
    }

    try {
      const { urls, source } = await searchPhotos(query);
      const photos = await downloadPhotos(urls, 3);
      if (photos.length === 0) {
        return await reply(formatError(`Found links for "${query}" but none could be downloaded. Try a different search.`));
      }

      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        const caption = i === 0
          ? `╭━━━〔 PHOTO SEARCH 🔍 〕━━━╮\n┃ 🔍 *Query:* ${query}\n┃ 🌐 *Source:* ${source}\n┃ 🖼️ *Results:* ${photos.length}\n╰━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`
          : `🖼️ *${query}* (${i + 1}/${photos.length})`;
        await sock.sendMessage(from, {
          image: photo.buffer,
          mimetype: photo.mimetype,
          caption
        }, i === 0 ? { quoted: rawMessage } : undefined);
      }
    } catch (err) {
      await reply(formatError(`Photo search failed: ${err.message}\n\nTry a different search term.`));
    }
  }
};
