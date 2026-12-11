const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'soundcloud',
  description: 'Search tracks, remixes, and podcasts on SoundCloud',
  category: 'music',
  aliases: ['scsearch', 'cloudmusic'],
  usage: '.soundcloud [track name]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a track name to search on SoundCloud.\nExample: *.soundcloud lofi hip hop*'));
    }

    const soundCloudUrl = `https://soundcloud.com/search?q=${encodeURIComponent(query)}`;

    const lines = [
      `🟠 *SoundCloud Query:* "${query}"`,
      `🎧 *Listen on SoundCloud:*`,
      `${soundCloudUrl}`,
      '',
      `✨ Explore official remixes, indie creators, and live sets directly.`
    ];

    await reply(formatCard('SOUNDCLOUD DISCOVERY', lines));
  }
};
