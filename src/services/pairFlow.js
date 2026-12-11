/**
 * Interactive pairing prompt state for .pair.
 * The next non-command message from the same chat+sender is treated as the
 * phone number. Codes are only ever delivered back to that same private chat.
 */

const logger = require('../helpers/logger');
const { isPrivateChatJid } = require('../helpers/pairingUtils');

const PENDING_TTL_MS = 2 * 60 * 1000;

class PairFlow {
  constructor() {
    this.pending = new Map(); // `${chatJid}:${senderNumber}` -> { timer, at }
  }

  _key(chatJid, senderNumber) {
    return `${chatJid}:${senderNumber}`;
  }

  hasPending(chatJid, senderNumber) {
    return this.pending.has(this._key(chatJid, senderNumber));
  }

  setPending(chatJid, senderNumber) {
    const key = this._key(chatJid, senderNumber);
    this.clearPending(chatJid, senderNumber);
    const timer = setTimeout(() => {
      this.pending.delete(key);
      logger.debug(`[PairFlow] Pairing prompt expired for ${key}`);
    }, PENDING_TTL_MS);
    if (typeof timer.unref === 'function') timer.unref();
    this.pending.set(key, { timer, at: Date.now() });
  }

  clearPending(chatJid, senderNumber) {
    const key = this._key(chatJid, senderNumber);
    const item = this.pending.get(key);
    if (item?.timer) clearTimeout(item.timer);
    this.pending.delete(key);
  }

  clearAll() {
    for (const item of this.pending.values()) {
      if (item?.timer) clearTimeout(item.timer);
    }
    this.pending.clear();
  }

  async start({ from, senderNumber, reply }) {
    if (!isPrivateChatJid(from)) {
      await reply(
        '🔒 *Pairing is private.*\n\nOpen a direct chat with the bot and send *.pair* there. Pairing codes are never posted in groups.'
      );
      return false;
    }

    if (this.hasPending(from, senderNumber)) {
      await reply('📱 You already have a pairing prompt open. Send your WhatsApp number with country code (e.g. 923XXXXXXXXX).');
      return false;
    }

    const manager = require('./userSessionManager');
    manager.preflight({ ownerNumber: senderNumber });

    this.setPending(from, senderNumber);
    await reply(
      [
        '╭━━━〔 🔗 LINK YOUR WHATSAPP 〕━━━╮',
        '┃ 📱 Send your WhatsApp number',
        '┃    with country code.',
        '┃',
        '┃ Example: *923XXXXXXXXX*',
        '┃',
        '┃ ⚠️ No +, spaces or leading 0.',
        '┃ ⏱️ You have 2 minutes.',
        '╰━━━━━━━━━━━━━━━━━━━━━━━━╯',
        'Send any command to cancel.',
        '> *KHAN MD BOT*     *POWERED BY MOAZZAM*'
      ].join('\n')
    );
    return true;
  }

  /**
   * Handles the follow-up message containing the phone number.
   * Returns true when the message belonged to the pairing flow.
   */
  async handlePendingMessage({ sock, rawMessage, messageInfo }) {
    const { from, senderNumber, body } = messageInfo || {};
    if (!from || !senderNumber || !body) return false;
    if (!this.hasPending(from, senderNumber)) return false;

    this.clearPending(from, senderNumber);

    const reply = async (content) => {
      const payload = typeof content === 'string' ? { text: content } : content;
      try {
        return await sock.sendMessage(from, payload, { quoted: rawMessage });
      } catch (e) {
        return await sock.sendMessage(from, payload);
      }
    };

    const manager = require('./userSessionManager');
    try {
      const result = await manager.beginPairing({
        requesterJid: from,
        requesterNumber: senderNumber,
        notifyJid: from,
        phoneNumber: body.trim(),
        quoted: rawMessage
      });
      await reply(
        [
          '╭━━━〔 ⏳ PAIRING STARTED 〕━━━╮',
          `┃ 📞 Number: ${result.masked}`,
          '┃ 🔄 Creating a secure WhatsApp',
          '┃    handshake...',
          '┃ 🔑 The pairing code will arrive',
          '┃    in this chat shortly.',
          '╰━━━━━━━━━━━━━━━━━━━━━━━━╯'
        ].join('\n')
      );
    } catch (err) {
      await reply(`❌ *Pairing Error*\n\n${err.message}`);
    }
    return true;
  }
}

module.exports = new PairFlow();
