const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Ytdl } = require('@distube/ytdl-core');
const ffmpegPath = require('ffmpeg-static');
const { formatError } = require('../../helpers/formatters');
const musicService = require('../../services/musicService');
const config = require('../../config/config');

module.exports = {
  name: 'ytmp4',
  description: 'Search and download YouTube videos as MP4',
  category: 'download',
  aliases: ['ytvideo', 'ytv'],
  usage: '.ytmp4 [video title or url]',
  permission: 'all',
  cooldown: 5,

  async execute({ text, sock, from, rawMessage, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a YouTube video title or link.\nExample: *.ytmp4 Node.js tutorial*'));
    }

    const tempDir = path.join(process.cwd(), 'temp', 'video');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
    const outFile = path.join(tempDir, `yt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mp4`);

    try {
      let videoUrl = query;
      let title = query;

      if (!/^https?:\/\//i.test(query)) {
        const track = await musicService.searchTrack(query);
        if (!track || !track.url) {
          return await reply(formatError(`No YouTube video found for "${query}".`));
        }
        videoUrl = track.url;
        title = track.title;
      } else if (!query.includes('youtube.com') && !query.includes('youtu.be')) {
        return await reply(formatError('Please provide a valid YouTube URL or search title.'));
      }

      const yt = new Ytdl();
      const info = await yt.getInfo(videoUrl);
      const durationSec = Number(info?.videoDetails?.lengthSeconds || 0);
      if (durationSec > 600) {
        return await reply(formatError('Video exceeds 10-minute WhatsApp download limit.'));
      }

      title = info?.videoDetails?.title || title;
      const formats = info.formats || [];

      const videoFmt =
        formats.find(f => f.hasVideo && f.container === 'mp4' && /avc1/i.test(f.codecs || '') && f.qualityLabel === '360p' && f.url) ||
        formats.find(f => f.hasVideo && f.container === 'mp4' && /avc1/i.test(f.codecs || '') && f.qualityLabel === '720p' && f.url) ||
        formats.find(f => f.hasVideo && f.container === 'mp4' && f.url);

      const audioFmt =
        formats.find(f => f.hasAudio && !f.hasVideo && f.container === 'mp4' && f.url) ||
        formats.find(f => f.hasAudio && !f.hasVideo && f.url);

      if (!videoFmt || !videoFmt.url) {
        return await reply(formatError('No compatible MP4 stream found for this YouTube video.'));
      }

      const ffArgs = audioFmt && audioFmt.url
        ? ['-y', '-i', videoFmt.url, '-i', audioFmt.url, '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart', outFile]
        : ['-y', '-i', videoFmt.url, '-c:v', 'copy', '-movflags', '+faststart', outFile];

      await new Promise((resolve, reject) => {
        const proc = spawn(ffmpegPath || 'ffmpeg', ffArgs);
        const timer = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch (e) {}
          reject(new Error('Video download/mux timed out.'));
        }, 60000);

        proc.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        proc.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0 && fs.existsSync(outFile)) resolve();
          else reject(new Error(`FFmpeg exited with code ${code}`));
        });
      });

      const stats = fs.statSync(outFile);
      if (stats.size > 50 * 1024 * 1024) {
        return await reply(formatError('Downloaded video exceeds WhatsApp 50 MB limit.'));
      }

      const buffer = fs.readFileSync(outFile);
      const caption = [
        '╭━━━〔 YOUTUBE VIDEO (YTMP4) 〕━━━╮',
        `┃ 🎬 *Title:* ${title}`,
        `┃ 📦 *Quality:* ${videoFmt.qualityLabel || 'MP4'}`,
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
      await reply(formatError(`YouTube MP4 download failed: ${err.message}`));
    } finally {
      try { if (fs.existsSync(outFile)) fs.unlinkSync(outFile); } catch (e) {}
    }
  }
};
