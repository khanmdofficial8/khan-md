const vv = require('./vv');

// The paired bot number is the owner's own WhatsApp, so its DM is the
// "message yourself" chat of the bot account.
const getOwnerDmJid = (sock) => {
  const id = sock?.user?.id;
  if (!id) return null;
  return `${id.split(':')[0].split('@')[0]}@s.whatsapp.net`;
};

module.exports = {
  name: 'vv2',
  description: 'Recover View-Once media and send it to your own DM instead of the current chat',
  category: 'media',
  aliases: [],
  usage: '.vv2 (reply to a View-Once message)',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, rawMessage, from, customDownloader }) {
    const dmJid = getOwnerDmJid(sock);
    vv.diag('vv2-target', { dmJid: dmJid || null, sourceJid: from || null });

    // Same recovery pipeline as .vv; only the destination changes.
    const dmReply = dmJid
      ? async (content) => {
        const payload = typeof content === 'string' ? { text: content } : content;
        return sock.sendMessage(dmJid, payload);
      }
      : null;

    await vv.vvCommand(sock, from, rawMessage, dmReply, customDownloader);
  },

  getOwnerDmJid
};
