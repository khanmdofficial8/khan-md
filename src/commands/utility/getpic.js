const { getContextInfo, getQuoted } = require('../../helpers/mediaUtils');
const { formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'getpic',
  description: 'Fetch the accessible WhatsApp profile picture of a user or the current chat',
  category: 'utility',
  aliases: ['pfp', 'profilepic'],
  usage: '.getpic [@user | number]',
  permission: 'all',
  cooldown: 3,

  async execute({ sock, from, reply, rawMessage, args, sender, isGroup }) {
    const ctx = getContextInfo(rawMessage && rawMessage.message);
    const quoted = getQuoted(rawMessage);

    let target = (ctx && ctx.mentionedJid && ctx.mentionedJid[0]) || null;
    if (!target && quoted && quoted.participant) target = quoted.participant;
    if (!target && args[0]) {
      const raw = String(args[0]).replace(/^@/, '').trim();
      if (/^\d{6,15}$/.test(raw)) target = `${raw}@s.whatsapp.net`;
    }
    if (!target) target = sender || (isGroup ? null : from);

    if (!target) {
      return await reply(formatError('Mention a user, reply to their message, or use *.getpic <number>*.'));
    }

    const number = target.split('@')[0];
    try {
      const url = await sock.profilePictureUrl(target, 'image');
      await sock.sendMessage(from, {
        image: { url },
        caption: `🖼️ *Profile picture of @${number}*`,
        mentions: [target]
      }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(
        `No accessible profile picture for @${number}.\n\n_Privacy settings may hide it, or no picture is set._`
      ));
    }
  }
};
