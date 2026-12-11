const axios = require('axios');
const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'spotify',
  description: 'Search Spotify for tracks, albums, and artist metadata',
  category: 'music',
  aliases: ['sp', 'spot'],
  usage: '.spotify [song title]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a track name to search on Spotify.\nExample: *.spotify Shape of You*'));
    }

    try {
      const searchUrl = `https://open.spotify.com/search/${encodeURIComponent(query)}`;

      // Fetch metadata from iTunes music API as verified authorized source
      const res = await axios.get(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&limit=1`, { timeout: 6000 }).catch(() => null);

      const track = res?.data?.results?.[0];

      const lines = [
        `🎧 *Track:* ${track ? track.trackName : query}`,
        track ? `👤 *Artist:* ${track.artistName}` : '',
        track ? `💿 *Album:* ${track.collectionName}` : '',
        '',
        `🟢 *Open in Spotify:*`,
        `${searchUrl}`
      ].filter(Boolean);

      await reply(formatCard('SPOTIFY MUSIC', lines));
    } catch (err) {
      await reply(formatError(`Spotify lookup error: ${err.message}`));
    }
  }
};
