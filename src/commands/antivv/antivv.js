const vv = require('../main/vv');

module.exports = {
  name: 'antivv',
  description: 'Open a View-Once photo, video or voice note (reply to it)',
  category: 'media',
  aliases: ['avv'],
  usage: '.antivv (reply to a View-Once message)',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, rawMessage, from, reply, customDownloader }) {
    await vv.vvCommand(sock, from, rawMessage, reply, customDownloader);
  }
};
