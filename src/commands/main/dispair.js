const sessionManager = require('../../services/userSessionManager');
const { maskNumber } = require('../../helpers/pairingUtils');

const buildCard = (phoneNumber) => [
  '╭━━━〔 🔌 SESSION DISCONNECTED 〕━━━╮',
  `┃ 📱 Number: ${maskNumber(phoneNumber)}`,
  '┃ ✅ Socket closed cleanly',
  '┃ 🗑️ Saved credentials removed',
  '┃ ⚡ Status: Unlinked',
  '╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯',
  'You can link again anytime with *.pair*.',
  '> *KHAN MD BOT*     *POWERED BY MOAZZAM*'
].join('\n');

module.exports = {
  name: 'dispair',
  description: 'Disconnect and remove your own linked WhatsApp bot session',
  category: 'main',
  aliases: ['unpair', 'unlinkwa'],
  usage: '.dispair',
  permission: 'all',
  isPrivateOnly: true,
  cooldown: 5,

  async execute({ from, sender, senderNumber, reply }) {
    try {
      const result = await sessionManager.dispair({
        requesterJid: sender,
        requesterNumber: senderNumber
      });
      const card = buildCard(result.phoneNumber);
      try {
        await reply(card);
      } catch (replyErr) {
        // .dispair may have been sent through the session being removed — its
        // socket is already closed, so confirm through the primary connection.
        const primary = require('../../core/connection').getSocket();
        if (primary) await primary.sendMessage(from, { text: card });
        else throw replyErr;
      }
    } catch (err) {
      await reply(`❌ *Disconnect Error*\n\n${err.message}`).catch(() => {});
    }
  }
};
