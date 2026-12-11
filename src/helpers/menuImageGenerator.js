const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const config = require('../config/config');
const logger = require('./logger');
const { formatUptime, getFormattedDate, getFormattedTime } = require('./formatters');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CACHE_IMAGE_PATH = path.resolve(process.cwd(), 'data/khan_md_menu.jpg');

class MenuImageGenerator {
  constructor() {
    this.cachedBuffer = null;
    this.isGenerating = false;
  }

  /**
   * Builds the HTML matching the exact reference video design
   */
  buildHtml({ botName, developerName, version, prefix, uptime, date, time, totalCmds, categories, commands, userName }) {
    // Group commands by category
    const categoriesHtml = categories.map(cat => {
      const catCmds = commands.filter(c => {
        if (c.enabled === false) return false;
        if (c.category === cat.id) return true;
        if (Array.isArray(c.crossCategories) && c.crossCategories.includes(cat.id)) return true;
        return false;
      });

      const uniqueNames = [...new Set(catCmds.map(c => c.name))].sort();
      if (uniqueNames.length === 0) return '';

      return `
        <div class="category-panel">
          <div class="category-header">===== ${cat.icon} ${cat.name.toUpperCase()} =====</div>
          <div class="cmd-list">
            ${uniqueNames.map(name => `<div class="cmd-item">${prefix}${name}</div>`).join('')}
          </div>
        </div>
      `;
    }).join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Orbitron:wght@700;900&family=Inter:wght@500;700&display=swap');

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      width: 620px;
      background: #020804;
      font-family: 'Share Tech Mono', monospace, sans-serif;
      color: #baffd0;
      padding: 16px;
    }

    .main-card {
      background: linear-gradient(180deg, #03140a 0%, #020e06 50%, #010804 100%);
      border: 2px solid #00ff66;
      border-radius: 24px;
      padding: 24px 20px;
      box-shadow: 0 0 30px rgba(0, 255, 102, 0.45), inset 0 0 25px rgba(0, 255, 102, 0.15);
      position: relative;
    }

    /* Top Title */
    .brand-header {
      text-align: center;
      margin-bottom: 18px;
    }

    .brand-title {
      font-family: 'Orbitron', sans-serif;
      font-size: 32px;
      font-weight: 900;
      color: #39ff14;
      text-shadow: 0 0 12px #00ff66, 0 0 25px #00ff88;
      letter-spacing: 2px;
    }

    .brand-sub {
      font-size: 13px;
      color: #00ff88;
      letter-spacing: 2px;
      margin-top: 4px;
      opacity: 0.9;
    }

    /* System Info Box */
    .system-info-box {
      background: rgba(4, 26, 13, 0.85);
      border: 1px solid rgba(0, 255, 102, 0.45);
      border-radius: 14px;
      padding: 14px 18px;
      margin-bottom: 16px;
      font-size: 13.5px;
      line-height: 1.8;
      box-shadow: 0 0 15px rgba(0, 255, 102, 0.12);
    }

    .info-line {
      display: flex;
      gap: 8px;
    }

    .info-bar { color: #00ff88; }
    .info-lbl { color: #88ffbb; font-weight: bold; }
    .info-val { color: #ffffff; }

    /* Profile Sub-card */
    .profile-card {
      background: rgba(3, 22, 11, 0.85);
      border: 1px solid rgba(0, 255, 102, 0.45);
      border-radius: 14px;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      gap: 16px;
      margin-bottom: 18px;
      box-shadow: 0 0 15px rgba(0, 255, 102, 0.15);
    }

    .avatar-box {
      width: 72px;
      height: 72px;
      border: 2px solid #00ff66;
      border-radius: 12px;
      background: radial-gradient(circle, #a855f7 0%, #00ff66 70%, #010804 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 0 15px rgba(0, 255, 102, 0.6);
      font-size: 32px;
    }

    .profile-details {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .profile-name {
      font-family: 'Orbitron', sans-serif;
      font-size: 18px;
      font-weight: 700;
      color: #39ff14;
      text-shadow: 0 0 8px #00ff88;
    }

    .profile-meta {
      font-size: 12px;
      color: #a3ffc7;
    }

    /* Category Panels */
    .category-panel {
      background: rgba(2, 20, 10, 0.85);
      border: 1px solid rgba(0, 255, 102, 0.4);
      border-radius: 14px;
      padding: 14px 16px;
      margin-bottom: 14px;
      box-shadow: 0 0 12px rgba(0, 255, 102, 0.1);
    }

    .category-header {
      font-family: 'Orbitron', sans-serif;
      font-size: 15px;
      font-weight: 700;
      color: #39ff14;
      text-align: center;
      letter-spacing: 1.5px;
      padding-bottom: 8px;
      border-bottom: 1px dashed rgba(0, 255, 102, 0.3);
      margin-bottom: 12px;
      text-shadow: 0 0 8px rgba(0, 255, 102, 0.5);
    }

    .cmd-list {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 7px 14px;
    }

    .cmd-item {
      font-size: 14.5px;
      font-weight: 700;
      color: #ffffff;
      padding: 3px 0;
      letter-spacing: 0.5px;
      text-shadow: 0 0 4px rgba(0, 255, 102, 0.3);
    }

    /* Footer */
    .card-footer {
      text-align: center;
      padding-top: 14px;
      border-top: 1px solid rgba(0, 255, 102, 0.25);
      font-size: 11.5px;
      color: #00ff88;
      letter-spacing: 1px;
    }

    .card-footer-sub {
      font-size: 10px;
      color: #72cca1;
      margin-top: 3px;
    }
  </style>
</head>
<body>
  <div class="main-card">
    <div class="brand-header">
      <div class="brand-title">⚡ ${botName} ⚡</div>
      <div class="brand-sub">• SYSTEM ONLINE • ${developerName} •</div>
    </div>

    <div class="system-info-box">
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">HELLO</span> <span class="info-val">${userName || 'User'} 🌸</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">VERSION</span> <span class="info-val">: ${version}</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">OWNER</span> <span class="info-val">: ${developerName}</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">DEVELOPER</span> <span class="info-val">: ${developerName}</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">MODE</span> <span class="info-val">: ${config.mode.toUpperCase()}</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">RUNTIME</span> <span class="info-val">: LIVE (${uptime})</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">PREFIX</span> <span class="info-val">: [ ${prefix} ]</span></div>
      <div class="info-line"><span class="info-bar">|</span> <span class="info-lbl">PLATFORM</span> <span class="info-val">: WhatsApp Multi-Device</span></div>
    </div>

    <div class="profile-card">
      <div class="avatar-box">⚡</div>
      <div class="profile-details">
        <div class="profile-name">⚡ ${developerName} ⚡</div>
        <div class="profile-meta">SYSTEM: ONLINE</div>
        <div class="profile-meta">SECURITY: ACTIVE</div>
        <div class="profile-meta">TIME: ${date}, ${time}</div>
      </div>
    </div>

    ${categoriesHtml}

    <div class="card-footer">
      <div>⚙️ ${developerName} | © 2026</div>
      <div class="card-footer-sub">ALL RIGHTS RESERVED • ${date} ${time}</div>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Generates or fetches the cached menu image Buffer
   */
  async getMenuImage(pluginLoader, userName = 'User') {
    if (this.cachedBuffer && fs.existsSync(CACHE_IMAGE_PATH)) {
      return this.cachedBuffer;
    }

    if (fs.existsSync(CACHE_IMAGE_PATH)) {
      this.cachedBuffer = fs.readFileSync(CACHE_IMAGE_PATH);
      return this.cachedBuffer;
    }

    return await this.renderMenuImage(pluginLoader, userName);
  }

  /**
   * Renders the menu image via Chrome screenshot
   */
  async renderMenuImage(pluginLoader, userName = 'User') {
    if (this.isGenerating) {
      // If already generating, wait for cached file
      await new Promise(res => setTimeout(res, 500));
      if (fs.existsSync(CACHE_IMAGE_PATH)) {
        return fs.readFileSync(CACHE_IMAGE_PATH);
      }
    }

    this.isGenerating = true;
    logger.info('Rendering KHAN MD Cyber Menu Image matching reference video...');

    let browser = null;
    try {
      browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu']
      });

      const page = await browser.newPage();
      await page.setViewport({ width: 620, height: 1000, deviceScaleFactor: 2 });

      const html = this.buildHtml({
        botName: config.botName,
        developerName: config.developerName,
        version: config.version,
        prefix: config.prefix,
        uptime: formatUptime(process.uptime()),
        date: getFormattedDate(),
        time: getFormattedTime(),
        totalCmds: pluginLoader.getAllCommands().length,
        categories: config.categories,
        commands: pluginLoader.getAllCommands(),
        userName
      });

      await page.setContent(html, { waitUntil: 'load' });

      const bodyEl = await page.$('body');
      const imageBuffer = await bodyEl.screenshot({ type: 'jpeg', quality: 90 });

      // Save to disk cache
      fs.writeFileSync(CACHE_IMAGE_PATH, imageBuffer);
      this.cachedBuffer = imageBuffer;

      logger.success(`Successfully generated and cached menu image: ${CACHE_IMAGE_PATH}`);
      return imageBuffer;
    } catch (err) {
      logger.error(`Failed to generate menu image: ${err.message}`, err);
      return null;
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
      this.isGenerating = false;
    }
  }
}

module.exports = new MenuImageGenerator();
