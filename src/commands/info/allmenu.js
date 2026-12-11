const fs = require('fs');
const path = require('path');
const menuGenerator = require('../../menus/menuGenerator');
const channelPromotion = require('../../services/channelPromotionService');
const logger = require('../../helpers/logger');

const ASSETS = path.join(__dirname, '..', '..', '..', 'assets');
const MENU_VIDEO = path.join(ASSETS, 'menu-video.mp4');
const MENU_AUDIO = path.join(ASSETS, 'menu-audio-lite.mp3');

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
  name: 'allmenu',
  description: 'Display all registered commands organized by category',
  category: 'info',
  aliases: ['fullmenu', 'cmdlist'],
  usage: '.allmenu',
  permission: 'all',
  cooldown: 3,

  async execute({ reply, sock, from, rawMessage, pluginLoader }) {
    const text = menuGenerator.generateAllMenu(pluginLoader);
    const sendOptions = { quoted: rawMessage, skipChannelPromotion: true };
    try {
      await sock.sendMessage(from, {
        video: getMenuVideo(),
        mimetype: 'video/mp4',
        fileName: 'KHAN MD Menu.mp4',
        caption: text,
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
