const fs = require('fs');
const { Ytdl } = require('@distube/ytdl-core');
const { formatCard, formatError } = require('../../helpers/formatters');
const musicService = require('../../services/musicService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'ytmp3',
  description: 'Search and download YouTube audio as playable MP3',
  category: 'music',
  aliases: ['ytaudio', 'yta'],
  usage: '.ytmp3 [song title or url]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, rawMessage, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a song name or YouTube video link.\nExample: *.ytmp3 Atif Aslam Tajdar e Haram*'));
    }

    let processedAudio = null;

    try {
      let track = null;
      if (/^https?:\/\//i.test(query)) {
        if (!query.includes('youtube.com') && !query.includes('youtu.be')) {
          return await reply(formatError('Please provide a valid YouTube URL or song title.'));
        }
        const yt = new Ytdl();
        const info = await yt.getInfo(query);
        const secs = Number(info?.videoDetails?.lengthSeconds || 0);
        track = {
          title: info?.videoDetails?.title || 'YouTube Audio',
          artist: info?.videoDetails?.author?.name || 'KHAN MD Music',
          duration: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`,
          seconds: secs,
          url: query
        };
      } else {
        track = await musicService.searchTrack(query);
      }

      if (!track || !track.url) {
        return await reply(formatError(`No YouTube audio found for "${query}".`));
      }

      processedAudio = await musicService.downloadAndProcessAudio(track);

      const infoCard = formatCard('YOUTUBE AUDIO (YTMP3)', [
        `🎵 *Title:* ${processedAudio.title}`,
        `👤 *Artist:* ${processedAudio.artist}`,
        `⏱️ *Duration:* ${processedAudio.duration}`,
        `📡 *Format:* MP3 Audio (128kbps)`
      ]);

      const [, audioBuffer] = await Promise.all([
        reply(infoCard).catch(() => {}),
        fs.promises.readFile(processedAudio.filePath)
      ]);

      const fileName = `${processedAudio.cleanTitle}.mp3`;
      if (sock && from) {
        await sock.sendMessage(from, {
          audio: audioBuffer,
          mimetype: 'audio/mpeg',
          ptt: false,
          fileName
        }, { quoted: rawMessage });
      } else {
        await reply({
          audio: audioBuffer,
          mimetype: 'audio/mpeg',
          ptt: false,
          fileName
        });
      }
    } catch (err) {
      logger.error(`[Command:ytmp3] Error for "${query}": ${err.message}`);
      await reply(formatError(`YouTube MP3 download failed: ${err.message}`));
    } finally {
      if (processedAudio && processedAudio.filePath) {
        musicService.cleanupFile(processedAudio.filePath);
      }
    }
  }
};
