const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const axios = require('axios');
const yts = require('yt-search');
const { Ytdl, Quality } = require('@distube/ytdl-core');
const logger = require('../helpers/logger');

class MusicService {
  constructor() {
    this.tempDir = path.join(process.cwd(), 'temp', 'audio');
    this.maxDurationSeconds = 600; // 10 minutes max per track
    this.maxConcurrentDownloads = 3;
    this.activeDownloads = 0;
    this.ensureTempDir();
  }

  /**
   * Ensures temporary audio output directory exists
   */
  ensureTempDir() {
    try {
      if (!fs.existsSync(this.tempDir)) {
        fs.mkdirSync(this.tempDir, { recursive: true });
      }
    } catch (err) {
      logger.error(`[MusicService] Failed to create temp audio directory: ${err.message}`);
    }
  }

  /**
   * Resolves FFmpeg executable path
   * Prioritizes ffmpeg-static; falls back to system PATH ffmpeg
   */
  getFFmpegPath() {
    try {
      const ffmpegStatic = require('ffmpeg-static');
      if (ffmpegStatic && fs.existsSync(ffmpegStatic)) {
        return ffmpegStatic;
      }
    } catch (e) {
      // ffmpeg-static module not available
    }

    // Fallback: check if system ffmpeg exists
    return 'ffmpeg';
  }

  /**
   * Cleans special characters from title for safe file naming
   */
  sanitizeFilename(name = '') {
    return name.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().substring(0, 50) || 'song';
  }

  /**
   * Parses a YouTube duration string like "3:53" or "1:02:15" into total seconds
   */
  parseDurationSeconds(durationStr = '') {
    const parts = String(durationStr).trim().split(':').map(Number);
    if (parts.some(isNaN)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1) return parts[0];
    return 0;
  }

  /**
   * Direct YouTube HTML search using axios (avoids yt-search Header overflow on Node 24)
   */
  async searchYouTubeDirect(cleanQuery) {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}&hl=en&gl=US`;
    const res = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      timeout: 12000
    });

    const match = res.data.match(/ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/);
    if (!match) return [];

    const data = JSON.parse(match[1]);
    const sections = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const videos = [];

    for (const sec of sections) {
      const items = sec.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const v = item.videoRenderer;
        if (!v || !v.videoId || !v.lengthText?.simpleText) continue;

        const duration = v.lengthText.simpleText;
        const seconds = this.parseDurationSeconds(duration);
        const title = v.title?.runs?.map(r => r.text).join('') || cleanQuery;
        const artist = v.ownerText?.runs?.[0]?.text || 'KHAN MD Music';
        const thumbs = v.thumbnail?.thumbnails || [];
        const thumbnail = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : '';

        videos.push({
          title,
          artist,
          duration,
          seconds,
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
          thumbnail,
          videoId: v.videoId,
          views: 0
        });
      }
    }

    return videos;
  }

  /**
   * Searches for a track on YouTube Music / YouTube
   * @param {string} query
   * @returns {Promise<object|null>}
   */
  async searchTrack(query) {
    const cleanQuery = (query || '').trim();
    if (!cleanQuery) return null;

    try {
      logger.info(`[MusicService] Searching for track: "${cleanQuery}"`);

      // Primary: Direct axios YouTube search (resilient against yt-search Header overflow)
      let videos = [];
      let directSucceeded = false;
      try {
        videos = await this.searchYouTubeDirect(cleanQuery);
        directSucceeded = true;
      } catch (directErr) {
        logger.warn(`[MusicService] Direct YouTube search failed (${directErr.message}), falling back to yt-search...`);
      }

      // Fallback: yt-search (only if direct search threw an error)
      if (!directSucceeded) {
        const searchRes = await yts(cleanQuery);
        if (searchRes && Array.isArray(searchRes.videos) && searchRes.videos.length > 0) {
          videos = searchRes.videos.map(v => ({
            title: v.title || cleanQuery,
            artist: v.author?.name || 'KHAN MD Music',
            duration: v.timestamp || `${Math.floor(v.seconds / 60)}:${v.seconds % 60}`,
            seconds: v.seconds || 0,
            url: v.url,
            thumbnail: v.thumbnail || v.image || '',
            videoId: v.videoId,
            views: v.views || 0
          }));
        }
      }

      if (!videos || videos.length === 0) {
        return null;
      }

      // Filter eligible videos (duration > 0, not a 24/7 livestream)
      const eligible = videos.filter(v => v.seconds > 0 && v.seconds <= 1800);
      return eligible[0] || videos[0] || null;
    } catch (err) {
      logger.error(`[MusicService] Search error for "${cleanQuery}": ${err.message}`);
      throw new Error(`Search failed: ${err.message}`);
    }
  }

  /**
   * Downloads and converts track to playable 128kbps MP3
   * @param {object} track
   * @param {number} timeoutMs
   * @returns {Promise<{filePath: string, size: number, title: string, artist: string, duration: string}>}
   */
  async downloadAndProcessAudio(track, timeoutMs = 75000) {
    if (!track || !track.url) {
      throw new Error('Invalid track information provided.');
    }

    // Check duration limit
    if (track.seconds > this.maxDurationSeconds) {
      throw new Error(`Track duration (${track.duration}) exceeds maximum allowed limit of 10 minutes.`);
    }

    // Check concurrency limit
    if (this.activeDownloads >= this.maxConcurrentDownloads) {
      throw new Error('Server is currently processing other audio requests. Please wait a moment and try again.');
    }

    this.ensureTempDir();
    const ffmpegPath = this.getFFmpegPath();
    const cleanName = this.sanitizeFilename(track.title);
    const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const outputFilePath = path.join(this.tempDir, `${cleanName}_${uniqueId}.mp3`);

    this.activeDownloads++;
    logger.info(`[MusicService] Active audio downloads: ${this.activeDownloads}/${this.maxConcurrentDownloads}`);

    return new Promise(async (resolve, reject) => {
      let isSettled = false;
      let ffmpegProcess = null;
      let audioStream = null;

      const safeReject = (err) => {
        if (isSettled) return;
        isSettled = true;
        this.activeDownloads = Math.max(0, this.activeDownloads - 1);
        this.cleanupFile(outputFilePath);
        reject(err);
      };

      const safeResolve = (data) => {
        if (isSettled) return;
        isSettled = true;
        this.activeDownloads = Math.max(0, this.activeDownloads - 1);
        resolve(data);
      };

      // Safety timeout
      const timer = setTimeout(() => {
        if (ffmpegProcess) {
          try { ffmpegProcess.kill('SIGKILL'); } catch (e) {}
        }
        if (audioStream && typeof audioStream.destroy === 'function') {
          audioStream.destroy();
        }
        safeReject(new Error('Audio download and processing timed out. Please try again.'));
      }, timeoutMs);

      try {
        const yt = new Ytdl();
        logger.info(`[MusicService] Fetching stream metadata for: ${track.url}`);
        const info = await yt.getInfo(track.url);

        if (!info || !info.formats || info.formats.length === 0) {
          clearTimeout(timer);
          return safeReject(new Error('No compatible audio stream found for this track.'));
        }

        audioStream = yt.download(info, {
          quality: Quality.HighestAudio,
          filter: { hasAudio: true, hasVideo: false }
        });

        // Spawn FFmpeg to convert incoming audio stream to standard 128kbps stereo MP3
        ffmpegProcess = spawn(ffmpegPath, [
          '-i', 'pipe:0',
          '-vn',
          '-b:a', '128k',
          '-ar', '44100',
          '-ac', '2',
          '-f', 'mp3',
          outputFilePath
        ]);

        audioStream.pipe(ffmpegProcess.stdin);

        audioStream.on('error', (streamErr) => {
          logger.error(`[MusicService] Audio stream error: ${streamErr.message}`);
          if (ffmpegProcess) {
            try { ffmpegProcess.kill('SIGKILL'); } catch (e) {}
          }
          clearTimeout(timer);
          safeReject(new Error(`Audio stream failed: ${streamErr.message}`));
        });

        ffmpegProcess.stdin.on('error', (stdinErr) => {
          // Ignored if stream closed early
        });

        ffmpegProcess.on('error', (procErr) => {
          logger.error(`[MusicService] FFmpeg spawn error: ${procErr.message}`);
          clearTimeout(timer);
          safeReject(new Error(
            `FFmpeg processing error: ${procErr.message}. Ensure FFmpeg is installed on your Windows system (winget install Gyan.FFmpeg).`
          ));
        });

        ffmpegProcess.on('close', (exitCode) => {
          clearTimeout(timer);

          if (exitCode !== 0) {
            logger.error(`[MusicService] FFmpeg exited with code ${exitCode}`);
            return safeReject(new Error('Audio conversion failed.'));
          }

          if (!fs.existsSync(outputFilePath)) {
            return safeReject(new Error('Processed audio file was not created.'));
          }

          const stats = fs.statSync(outputFilePath);
          if (stats.size < 10240) {
            return safeReject(new Error('Downloaded audio file is invalid or empty.'));
          }

          logger.success(`[MusicService] Successfully processed audio: ${outputFilePath} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);

          safeResolve({
            filePath: outputFilePath,
            size: stats.size,
            title: track.title,
            artist: track.artist,
            duration: track.duration,
            cleanTitle: cleanName
          });
        });
      } catch (err) {
        clearTimeout(timer);
        logger.error(`[MusicService] Exception in downloadAndProcessAudio: ${err.message}`);
        safeReject(err);
      }
    });
  }

  /**
   * Safely deletes temporary audio file
   * @param {string} filePath
   */
  cleanupFile(filePath) {
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        logger.debug(`[MusicService] Cleaned up temporary audio: ${filePath}`);
      }
    } catch (err) {
      logger.warn(`[MusicService] Failed to cleanup ${filePath}: ${err.message}`);
    }
  }

  /**
   * Periodically cleans up orphan files in temp audio directory older than 30 minutes
   */
  cleanupStaleFiles() {
    try {
      if (!fs.existsSync(this.tempDir)) return;
      const files = fs.readdirSync(this.tempDir);
      const now = Date.now();
      const maxAgeMs = 30 * 60 * 1000; // 30 minutes

      for (const file of files) {
        const fullPath = path.join(this.tempDir, file);
        try {
          const stats = fs.statSync(fullPath);
          if (now - stats.mtimeMs > maxAgeMs) {
            fs.unlinkSync(fullPath);
            logger.info(`[MusicService] Removed stale audio temp file: ${file}`);
          }
        } catch (e) {}
      }
    } catch (err) {
      logger.warn(`[MusicService] Error cleaning stale audio files: ${err.message}`);
    }
  }
}

const musicService = new MusicService();
module.exports = musicService;
