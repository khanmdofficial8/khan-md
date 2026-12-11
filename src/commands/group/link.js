const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'link',
  description: 'Retrieve or revoke the active WhatsApp group invite link',
  category: 'group',
  isGroupOnly: true,
  aliases: ['grouplink', 'glink', 'revoke'],
  usage: '.link or .revoke',
  permission: 'admin',
  cooldown: 4,

  async execute({ command, sock, from, reply }) {
    try {
      if (command === 'revoke') {
        const newCode = await sock.groupRevokeInvite(from);
        const lines = [
          `🔄 *Group Invite Link Revoked!*`,
          `✨ *New Link:* https://chat.whatsapp.com/${newCode}`
        ];
        return await reply(formatCard('LINK REVOCATION', lines));
      }

      const code = await sock.groupInviteCode(from);
      const lines = [
        `🔗 *Official Group Invite Link:*`,
        `https://chat.whatsapp.com/${code}`,
        '',
        `💡 *Tip:* Only share with trusted members.`
      ];

      await reply(formatCard('GROUP INVITE LINK', lines));
    } catch (err) {
      await reply(formatError(`Failed to manage group link: ${err.message}. (Ensure the bot is a Group Admin)`));
    }
  }
};
