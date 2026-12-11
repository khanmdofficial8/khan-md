const axios = require('axios');
const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'lyrics',
  description: 'Search complete song lyrics by title or artist',
  category: 'music',
  crossCategories: ['ai', 'search'],
  aliases: ['bol', 'songlyrics'],
  usage: '.lyrics [song name]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const song = (text || '').trim();
    if (!song) {
      return await reply(formatError('Please enter a song name.\nExample: *.lyrics Faded Alan Walker* or *.lyrics Pasoori*'));
    }

    try {
      // 1. Try public lyrics API
      const res = await axios.get(`https://api.lyrics.ovh/v1/${encodeURIComponent(song.split(' ')[0])}/${encodeURIComponent(song)}`, { timeout: 5000 }).catch(() => null);

      if (res && res.data && res.data.lyrics) {
        const lines = [
          `🎵 *Song:* ${song}`,
          '',
          res.data.lyrics.slice(0, 1500)
        ];
        return await reply(formatCard('SONG LYRICS', lines));
      }

      // 2. Fallback to AI lyrical retrieval
      const prompt = `Provide the verified English or original lyrics for the song "${song}". Include artist name and chorus:`;
      const aiRes = await axios.get(`https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai`, { timeout: 12000 });

      const lines = [
        `🎵 *Song:* ${song}`,
        '',
        aiRes.data.trim()
      ];

      await reply(formatCard('SONG LYRICS', lines));
    } catch (err) {
      await reply(formatError(`Could not find lyrics for "${song}".`));
    }
  }
};
