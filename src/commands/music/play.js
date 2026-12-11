const fs = require('fs');
const musicService = require('../../services/musicService');
const config = require('../../config/config');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'play',
  description: 'Search, download and deliver playable audio directly to WhatsApp',
  category: 'music',
  aliases: ['song', 'music', 'mp3'],
  usage: '.play [song title or artist]',
  permission: 'all',
  cooldown: 5,

  async execute(context) {
    const { text, reply, sock, from, rawMessage } = context;
    const query = (text || '').trim();

    if (!query) {
      return await reply(
        `╭━━〔 KHAN MD MUSIC 〕━━╮\n` +
        `┃ ❌ Please provide a song name!\n` +
        `┃ 💡 Example: *.play Shape of You*\n` +
        `┃ 💡 Example: *.play Believer*\n` +
        `┃ 💡 Example: *.play Night Changes*\n` +
        `╰━━━━━━━━━━━━━━━━━━╯`
      );
    }

    // Step 1 & 2: Send searching indicator and search for track in parallel for faster response
    let processedAudio = null;

    try {
      const [, track] = await Promise.all([
        reply(
          `╭━━〔 KHAN MD MUSIC 〕━━╮\n` +
          `┃ 🔎 Searching your song...\n` +
          `╰━━━━━━━━━━━━━━━━━━╯`
        ).catch(() => {}),
        musicService.searchTrack(query)
      ]);

      if (!track) {
        return await reply(
          `╭━━〔 KHAN MD MUSIC 〕━━╮\n` +
          `┃ ❌ Song not found!\n` +
          `┃ Could not find: "${query}"\n` +
          `┃ Please check spelling or artist.\n` +
          `╰━━━━━━━━━━━━━━━━━━╯`
        );
      }

      // Step 4: Download and process audio stream via FFmpeg to 128kbps MP3
      logger.info(`[Command:play] Downloading & converting: ${track.title} (${track.duration})`);
      processedAudio = await musicService.downloadAndProcessAudio(track);

      // Step 5 & 6: Send track info card and read audio buffer in parallel
      const infoMessage = [
        `╭━━〔 NOW PLAYING 〕━━╮`,
        `┃ 🎵 Title: ${processedAudio.title}`,
        `┃ 👤 Artist: ${processedAudio.artist}`,
        `┃ ⏱️ Duration: ${processedAudio.duration}`,
        `┃ 👑 KHAN MD`,
        `╰━━━━━━━━━━━━━━━━━━╯`
      ].join('\n');

      const [, audioBuffer] = await Promise.all([
        reply(infoMessage).catch(() => {}),
        fs.promises.readFile(processedAudio.filePath)
      ]);
      const fileName = `${processedAudio.cleanTitle}.mp3`;

      if (sock && from) {
        try {
          await sock.sendMessage(from, {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
            ptt: false,
            fileName: fileName
          }, { quoted: rawMessage });
        } catch (sendErr) {
          logger.warn(`[Command:play] Quoted audio send failed (${sendErr.message}), sending directly...`);
          await sock.sendMessage(from, {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
            ptt: false,
            fileName: fileName
          });
        }
      } else {
        // If sock is mock or unavailable in test, use reply payload
        await reply({
          audio: audioBuffer,
          mimetype: 'audio/mpeg',
          ptt: false,
          fileName: fileName
        });
      }

      logger.success(`[Command:play] Audio successfully delivered for "${track.title}"`);
    } catch (err) {
      logger.error(`[Command:play] Error processing song "${query}": ${err.message}`);
      await reply(
        `╭━━〔 KHAN MD MUSIC 〕━━╮\n` +
        `┃ ❌ Failed to fetch audio:\n` +
        `┃ ${err.message || 'Unknown processing error'}\n` +
        `╰━━━━━━━━━━━━━━━━━━╯`
      );
    } finally {
      // Step 7: Safe cleanup
      if (processedAudio && processedAudio.filePath) {
        musicService.cleanupFile(processedAudio.filePath);
      }
      musicService.cleanupStaleFiles();
    }
  }
};
