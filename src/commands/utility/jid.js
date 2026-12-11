/**
 * KHAN MD - JID Info + Channel JID Extractor Command
 * Developer: MOAZZAM
 *
 * No argument: shows user / chat / group / quoted JIDs of the current message.
 * Channel link argument: keeps the original channel JID extraction feature.
 */

const jidService = require('../../services/jidService');
const { getQuoted, getContextInfo } = require('../../helpers/mediaUtils');
const { formatCard, formatError } = require('../../helpers/formatters');

const isChannelInput = (input) => /^https?:\/\//i.test(input)
  || /whatsapp\.com\/channel/i.test(input)
  || /chat\.whatsapp\.com/i.test(input);

module.exports = {
  name: 'jid',
  description: 'Show user/chat/group JIDs, or extract a Channel JID from a link',
  category: 'utility',
  aliases: ['channeljid', 'cjid', 'findjid'],
  usage: '.jid [channel_link]',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, args, reply, from, sender, isGroup, groupMetadata, rawMessage }) {
    const rawInput = (args[0] || '').trim();

    if (rawInput) {
      if (isChannelInput(rawInput)) {
        return await jidService.extractChannelJid({ sock, input: rawInput, reply });
      }
      return await reply(formatError(
        `Unknown input.\n\n• ${'.jid'} → show current JIDs\n• ${'.jid <channel_link>'} → extract Channel JID`
      ));
    }

    const ctx = getContextInfo(rawMessage && rawMessage.message);
    const quoted = getQuoted(rawMessage);
    const mentions = (ctx && ctx.mentionedJid) || [];

    const lines = [
      `👤 *Your JID:* \`${sender}\``,
      `💬 *Chat JID:* \`${from}\``,
      isGroup && groupMetadata ? `👥 *Group JID:* \`${groupMetadata.id || from}\`` : null,
      quoted && quoted.participant ? `↩️ *Quoted Sender:* \`${quoted.participant}\`` : null,
      quoted && quoted.stanzaId ? `🆔 *Quoted Message ID:* \`${quoted.stanzaId}\`` : null,
      mentions.length ? `📣 *Mentions:* ${mentions.map((j) => `\`${j}\``).join(', ')}` : null,
      `🤖 *Bot JID:* \`${sock.user?.id || 'unknown'}\``,
      '',
      '💡 Channel JID: *.jid <channel_link>*'
    ].filter(Boolean);

    await reply(formatCard('JID INFO', lines));
  }
};
