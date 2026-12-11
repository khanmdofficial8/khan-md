/**
 * KHAN MD — Premium Automatic Group Welcome Service
 * Developer: MOAZZAM
 *
 * Features:
 * - Handles Baileys v7 & v6 `group-participants.update` events (`action === 'add'`).
 * - Supports single and simultaneous multiple new members.
 * - Real WhatsApp `@mention` tagging using `mentions` + `contextInfo.mentionedJid`.
 * - Deduplication cache to prevent duplicate welcome messages on reconnects/replays.
 * - Automatic 512x512 WebP Welcome Sticker delivery with safe error handling.
 * - Per-group persistent enable/disable state via `db.js`.
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const config = require('../config/config');
const db = require('../database/index');
const logger = require('../helpers/logger');
const permissions = require('../core/permissions');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

class WelcomeService {
  constructor() {
    this.DEDUP_TTL_MS = 60 * 1000; // 60 seconds deduplication window
    this.recentWelcomes = new Map(); // `${groupJid}:${cleanNumber}` -> timestamp
    this.cachedStickerBuffer = null;
    this.cachedImageBuffer = null;
  }

  /**
   * Normalizes a Baileys v6/v7 participant entry (string or object) into { jid, cleanNumber }
   */
  normalizeParticipant(participant) {
    if (!participant) return null;

    let jid = null;
    if (typeof participant === 'string') {
      jid = participant.trim();
    } else if (typeof participant === 'object') {
      // Baileys v7 emits { id, phoneNumber, lid, jid }
      jid = (participant.phoneNumber || participant.id || participant.jid || participant.lid || '').trim();
    }

    if (!jid || !jid.includes('@')) return null;

    const cleanNumber = permissions.getCleanNumber(jid);
    if (!cleanNumber) return null;

    return { jid, cleanNumber };
  }

  /**
   * Checks whether a participant JID belongs to the bot itself
   */
  isBotSelf(sock, cleanNumber) {
    if (!sock?.user || !cleanNumber) return false;
    const botPn = permissions.getCleanNumber(sock.user.id);
    const botLid = permissions.getCleanNumber(sock.user.lid);
    return (botPn && cleanNumber === botPn) || (botLid && cleanNumber === botLid);
  }

  /**
   * Prunes expired deduplication entries and checks if participant was recently welcomed
   */
  isDuplicateWelcome(groupJid, cleanNumber) {
    const now = Date.now();
    for (const [key, ts] of this.recentWelcomes.entries()) {
      if (now - ts >= this.DEDUP_TTL_MS) {
        this.recentWelcomes.delete(key);
      }
    }

    const key = `${groupJid}:${cleanNumber}`;
    const lastTs = this.recentWelcomes.get(key);
    return Boolean(lastTs && now - lastTs < this.DEDUP_TTL_MS);
  }

  /**
   * Records a welcomed participant in the deduplication cache
   */
  markWelcomed(groupJid, cleanNumber) {
    const key = `${groupJid}:${cleanNumber}`;
    this.recentWelcomes.set(key, Date.now());
  }

  /**
   * Returns the default GURU JI welcome message template
   */
  getDefaultWelcomeMessage() {
    return [
      '*WELCOME @mamber* 😚',
      '',
      '* *GURU JI KI TARAF SA WELCOME*☠️',
      '',
      '* *SHARAFAT SA RAHNA GURU JI KI NAZAR HAR JAGAH HA*👀',
      '',
      `${config.branding}`
    ].join('\n');
  }

  /**
   * Builds the welcome message with real WhatsApp @mentions
   * Supports per-group custom welcomeMsg, global welcomeMsg, or default template
   */
  buildWelcomeMessage(participants, groupJid = null) {
    const mentionTags = participants.map(p => `@${p.cleanNumber}`).join(' ');

    let template = '';
    if (groupJid) {
      const group = db.getGroup(groupJid);
      if (group && group.welcomeMsg && group.welcomeMsg.trim()) {
        template = group.welcomeMsg.trim();
      }
    }

    if (!template) {
      const settings = db.getSettings ? db.getSettings() : {};
      if (settings && settings.welcomeMsg && settings.welcomeMsg.trim()) {
        template = settings.welcomeMsg.trim();
      }
    }

    if (!template) {
      template = this.getDefaultWelcomeMessage();
    }

    // Replace mention placeholders (@mamber, @member, @user, {member}, {user})
    const hasPlaceholder = /@(mamber|member|user)|\{(mamber|member|user)\}/i.test(template);
    let formatted = template.replace(/@(mamber|member|user)|\{(mamber|member|user)\}/gi, mentionTags);

    if (!hasPlaceholder && mentionTags) {
      formatted = `${mentionTags}\n\n${formatted}`;
    }

    if (config.branding && !formatted.includes('KHAN MD')) {
      formatted = `${formatted}\n\n${config.branding}`;
    }

    return formatted;
  }

  /**
   * Updates welcome message for a group or globally
   */
  setWelcomeMessage(groupJid, message, isGlobal = false) {
    const cleanMsg = (message || '').trim();
    if (isGlobal || !groupJid) {
      db.updateSettings(s => {
        s.welcomeMsg = cleanMsg;
      });
    } else {
      db.updateGroup(groupJid, g => {
        g.welcomeMsg = cleanMsg;
      });
    }
    db.saveNow();
    return cleanMsg;
  }

  /**
   * Saves a custom welcome image for a group or globally (assets/welcome_image.jpg)
   */
  setWelcomeImage(groupJid, imageBuffer, isGlobal = false) {
    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error('Empty image buffer.');
    }

    if (isGlobal || !groupJid) {
      const targetPath = config.welcomeImagePath;
      const dir = path.dirname(targetPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(targetPath, imageBuffer);
      this.cachedImageBuffer = imageBuffer;
      return targetPath;
    }

    const safeGroup = groupJid.replace(/[^a-zA-Z0-9_-]/g, '_');
    const customDir = path.join(path.dirname(config.welcomeImagePath), 'groups');
    if (!fs.existsSync(customDir)) fs.mkdirSync(customDir, { recursive: true });
    const targetPath = path.join(customDir, `${safeGroup}.jpg`);
    fs.writeFileSync(targetPath, imageBuffer);

    db.updateGroup(groupJid, g => {
      g.welcomeImage = targetPath;
    });
    db.saveNow();
    return targetPath;
  }

  /**
   * Resets welcome message & image back to default
   */
  resetWelcome(groupJid, isGlobal = false) {
    if (isGlobal || !groupJid) {
      db.updateSettings(s => {
        delete s.welcomeMsg;
      });
      this.cachedImageBuffer = null;
    } else {
      const group = db.getGroup(groupJid);
      if (group && group.welcomeImage && fs.existsSync(group.welcomeImage)) {
        try { fs.unlinkSync(group.welcomeImage); } catch (e) {}
      }
      db.updateGroup(groupJid, g => {
        g.welcomeMsg = '';
        delete g.welcomeImage;
      });
    }
    db.saveNow();
  }

  /**
   * Generates a real 512x512 WhatsApp-compatible transparent WebP welcome sticker
   * if the configured sticker asset does not exist yet.
   */
  async generateDefaultWelcomeSticker(targetPath) {
    const puppeteer = require('puppeteer-core');
    const ffmpegPath = require('ffmpeg-static');

    if (!fs.existsSync(CHROME_PATH)) {
      throw new Error('Chrome executable not found for sticker generation.');
    }
    if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
      throw new Error('ffmpeg-static binary not found for WebP conversion.');
    }

    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const tmpPng = path.join(dir, `.tmp_welcome_${Date.now()}.png`);

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 512px;
    height: 512px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: 'Segoe UI', Arial, sans-serif;
  }
  .badge {
    width: 470px;
    height: 470px;
    border-radius: 56px;
    background: linear-gradient(145deg, #0b162c 0%, #102a54 50%, #091224 100%);
    border: 8px solid #38bdf8;
    box-shadow: 0 0 36px rgba(56, 189, 248, 0.55), inset 0 0 28px rgba(56, 189, 248, 0.25);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 28px;
    position: relative;
  }
  .sparkles {
    font-size: 56px;
    margin-bottom: 10px;
    filter: drop-shadow(0 4px 10px rgba(0,0,0,0.5));
  }
  .title {
    font-size: 62px;
    font-weight: 900;
    letter-spacing: 3px;
    background: linear-gradient(180deg, #ffffff 0%, #38bdf8 60%, #0284c7 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0 4px 8px rgba(0,0,0,0.6));
    margin-bottom: 10px;
  }
  .subtitle {
    font-size: 26px;
    font-weight: 700;
    color: #fde047;
    letter-spacing: 2px;
    text-transform: uppercase;
    margin-bottom: 24px;
    text-shadow: 0 2px 6px rgba(0,0,0,0.6);
  }
  .pill {
    background: rgba(56, 189, 248, 0.18);
    border: 2px solid #38bdf8;
    border-radius: 999px;
    padding: 10px 26px;
    color: #e0f2fe;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 1.5px;
  }
</style>
</head>
<body>
  <div class="badge">
    <div class="sparkles">🎉✨👑</div>
    <div class="title">WELCOME</div>
    <div class="subtitle">TO THE FAMILY</div>
    <div class="pill">⚡ KHAN MD BOT</div>
  </div>
</body>
</html>`;

    const browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 512, height: 512, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load' });
      await page.screenshot({ path: tmpPng, omitBackground: true });
    } finally {
      await browser.close();
    }

    await new Promise((resolve, reject) => {
      execFile(
        ffmpegPath,
        [
          '-y',
          '-i', tmpPng,
          '-vcodec', 'libwebp',
          '-vf', 'scale=512:512,format=rgba',
          '-lossless', '0',
          '-compression_level', '6',
          '-q:v', '80',
          '-preset', 'picture',
          '-an',
          targetPath
        ],
        (err) => {
          try {
            if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
          } catch (e) {}
          if (err) return reject(err);
          resolve();
        }
      );
    });

    logger.info(`[WelcomeService] Generated default WebP welcome sticker at ${targetPath}`);
    return fs.readFileSync(targetPath);
  }

  /**
   * Loads the configured welcome image buffer (per-group override or global default)
   */
  getWelcomeImageBuffer(groupJid = null) {
    if (groupJid) {
      const group = db.getGroup(groupJid);
      if (group && group.welcomeImage && fs.existsSync(group.welcomeImage)) {
        const customBuf = fs.readFileSync(group.welcomeImage);
        if (customBuf && customBuf.length > 0) {
          return customBuf;
        }
      }
    }

    if (this.cachedImageBuffer) {
      return this.cachedImageBuffer;
    }

    const imagePath = config.welcomeImagePath;
    if (imagePath && fs.existsSync(imagePath)) {
      const buf = fs.readFileSync(imagePath);
      if (buf && buf.length > 0) {
        this.cachedImageBuffer = buf;
        return buf;
      }
    }
    return null;
  }

  /**
   * Loads the configured welcome sticker WebP buffer (with memory cache & auto-generation fallback)
   */
  async getWelcomeStickerBuffer() {
    if (this.cachedStickerBuffer) {
      return this.cachedStickerBuffer;
    }

    const stickerPath = config.welcomeStickerPath;
    if (fs.existsSync(stickerPath)) {
      const buf = fs.readFileSync(stickerPath);
      if (buf && buf.length > 0) {
        this.cachedStickerBuffer = buf;
        return buf;
      }
    }

    const generated = await this.generateDefaultWelcomeSticker(stickerPath);
    this.cachedStickerBuffer = generated;
    return generated;
  }

  /**
   * Main handler for Baileys `group-participants.update` events
   */
  async handleParticipantsUpdate(sock, update) {
    try {
      if (!sock || !update) return { handled: false, reason: 'invalid_input' };

      const groupJid = update.id;
      if (!groupJid || !permissions.isGroup(groupJid)) {
        return { handled: false, reason: 'not_group' };
      }

      // Handle participant removals (Goodbye / Farewell)
      if (update.action === 'remove') {
        const groupSettings = db.getGroup(groupJid);
        if (!groupSettings.goodbye) {
          return { handled: false, reason: 'goodbye_disabled' };
        }

        const rawParticipants = Array.isArray(update.participants) ? update.participants : [];
        const departed = [];
        for (const rawP of rawParticipants) {
          const parsed = this.normalizeParticipant(rawP);
          if (!parsed || this.isBotSelf(sock, parsed.cleanNumber)) continue;
          departed.push(parsed);
        }

        if (departed.length === 0) {
          return { handled: false, reason: 'no_eligible_departed_members' };
        }

        const mentionJids = departed.map(m => m.jid);
        const mentionTags = departed.map(m => `@${m.cleanNumber}`).join(' ');
        const farewellText = [
          `👋 *GOODBYE* ${mentionTags}`,
          '',
          `Allah Hafiz! Aapke ache mustaqbil ke liye dua go hain.`,
          '',
          `${config.branding}`
        ].join('\n');

        await sock.sendMessage(
          groupJid,
          { text: farewellText, mentions: mentionJids },
          { skipChannelPromotion: true }
        );

        logger.info(`[WelcomeService] Sent goodbye message to ${groupJid} for ${departed.map(m => m.cleanNumber).join(', ')}`);
        return { handled: true, action: 'goodbye', groupJid, count: departed.length };
      }

      // Only handle participant additions (covers direct add, invite link, join-request approval)
      if (update.action !== 'add') {
        return { handled: false, reason: `ignored_action_${update.action}` };
      }

      const groupSettings = db.getGroup(groupJid);
      if (!groupSettings.welcome) {
        return { handled: false, reason: 'welcome_disabled' };
      }

      const rawParticipants = Array.isArray(update.participants) ? update.participants : [];
      if (rawParticipants.length === 0) {
        return { handled: false, reason: 'no_participants' };
      }

      // Normalize, deduplicate, and exclude bot itself
      const seenNumbers = new Set();
      const newMembers = [];

      for (const rawP of rawParticipants) {
        const parsed = this.normalizeParticipant(rawP);
        if (!parsed) continue;
        if (this.isBotSelf(sock, parsed.cleanNumber)) continue;
        if (seenNumbers.has(parsed.cleanNumber)) continue;
        if (this.isDuplicateWelcome(groupJid, parsed.cleanNumber)) {
          logger.debug(`[WelcomeService] Skipping duplicate welcome for ${parsed.cleanNumber} in ${groupJid}`);
          continue;
        }

        seenNumbers.add(parsed.cleanNumber);
        newMembers.push(parsed);
      }

      if (newMembers.length === 0) {
        return { handled: false, reason: 'no_eligible_new_members' };
      }

      // Mark members as welcomed before sending to prevent race-condition duplicates
      for (const member of newMembers) {
        this.markWelcomed(groupJid, member.cleanNumber);
      }

      const mentionJids = newMembers.map(m => m.jid);
      const welcomeText = this.buildWelcomeMessage(newMembers, groupJid);

      // Build contextInfo with both real @mentions and official Channel JID attribution
      const channelPromotionService = require('./channelPromotionService');
      const contextInfo = channelPromotionService.getChannelContextInfo({
        mentionedJid: mentionJids
      });
      // Ensure the exact requested channel newsletter JID is attached
      contextInfo.forwardedNewsletterMessageInfo = {
        newsletterJid: '120363433034449857@newsletter',
        serverMessageId: 1,
        newsletterName: config.channelName || 'KHAN MD OFFICIAL CHANNEL'
      };

      // 1. Send welcome image + caption (or fallback to text if image not available) with real WhatsApp mentions & channel link
      const welcomeImageBuffer = this.getWelcomeImageBuffer(groupJid);
      if (welcomeImageBuffer) {
        await sock.sendMessage(
          groupJid,
          {
            image: welcomeImageBuffer,
            caption: welcomeText,
            mentions: mentionJids,
            contextInfo
          },
          { skipChannelPromotion: true }
        );
      } else {
        await sock.sendMessage(
          groupJid,
          {
            text: welcomeText,
            mentions: mentionJids,
            contextInfo
          },
          { skipChannelPromotion: true }
        );
      }

      logger.info(`[WelcomeService] Sent welcome message to ${groupJid} for ${newMembers.map(m => m.cleanNumber).join(', ')}`);

      // 2. Send welcome sticker (non-fatal if sticker fails)
      let stickerSent = false;
      try {
        const stickerBuffer = await this.getWelcomeStickerBuffer();
        if (stickerBuffer && stickerBuffer.length > 0) {
          await sock.sendMessage(
            groupJid,
            { sticker: stickerBuffer },
            { skipChannelPromotion: true }
          );
          stickerSent = true;
          logger.info(`[WelcomeService] Sent welcome sticker to ${groupJid}`);
        }
      } catch (stickerErr) {
        logger.warn(`[WelcomeService] Failed to send welcome sticker to ${groupJid}: ${stickerErr.message}`);
      }

      return {
        handled: true,
        groupJid,
        welcomedCount: newMembers.length,
        mentionJids,
        stickerSent
      };
    } catch (err) {
      logger.error(`[WelcomeService] Error handling participant update: ${err.message}`, err);
      return { handled: false, reason: 'error', error: err.message };
    }
  }
}

module.exports = new WelcomeService();
