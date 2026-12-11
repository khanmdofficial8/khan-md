const fs = require('fs');
const path = require('path');
const menuGenerator = require('../../menus/menuGenerator');
const channelPromotion = require('../../services/channelPromotionService');
const logger = require('../../helpers/logger');

const ASSETS = path.join(__dirname, '..', '..', '..', 'assets');
const MENU_VIDEO = path.join(ASSETS, 'menu-video.mp4');
const MENU_AUDIO = path.join(ASSETS, 'menu-audio-lite.mp3');
const MAX_CAPTION = 1000;

let menuVideoBuffer = null;
let menuAudioBuffer = null;
const getMenuVideo = () => {
  if (!menuVideoBuffer) menuVideoBuffer = fs.readFileSync(MENU_VIDEO);
  return menuVideoBuffer;
};
const getMenuAudio = () => {
  if (!menuAudioBuffer) menuAudioBuffer = fs.readFileSync(MENU_AUDIO);
  return menuAudioBuffer;
};

module.exports = {
  name: 'menu',
  description: 'Display the menu categories directory of KHAN MD',
  category: 'info',
  aliases: ['helpmenu'],
  usage: '.menu',
  permission: 'all',
  cooldown: 2,

  async execute({ reply, sock, from, rawMessage, pluginLoader }) {
    const text = menuGenerator.generateMainMenu(pluginLoader);
    const captionFits = text.length <= MAX_CAPTION;
    const sendOptions = { quoted: rawMessage, skipChannelPromotion: true };
    try {
      await sock.sendMessage(from, {
        video: getMenuVideo(),
        mimetype: 'video/mp4',
        fileName: 'KHAN MD Menu.mp4',
        caption: captionFits ? text : '📋 *KHAN MD MENU*',
        contextInfo: channelPromotion.getChannelContextInfo()
      }, sendOptions);
      if (!captionFits) await sock.sendMessage(from, {
        text,
        contextInfo: channelPromotion.getChannelContextInfo()
      }, sendOptions);
    } catch (err) {
      logger.warn(`Menu video send failed: ${err.message}`);
      await sock.sendMessage(from, {
        text,
        contextInfo: channelPromotion.getChannelContextInfo()
      }, sendOptions);
    }
    try {
      await sock.sendMessage(from, {
        audio: getMenuAudio(),
        mimetype: 'audio/mpeg',
        fileName: 'KHAN MD Menu.mp3',
        contextInfo: channelPromotion.getChannelContextInfo()
      }, sendOptions);
    } catch (err) {
      logger.warn(`Menu audio send failed: ${err.message}`);
    }
  }
};
