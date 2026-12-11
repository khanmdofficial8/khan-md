const { formatCard, formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'groupinfo',
  description: 'View full group metadata, creation date, admins, and rules',
  category: 'group',
  crossCategories: ['utility'],
  isGroupOnly: true,
  aliases: ['ginfo', 'infogroup'],
  usage: '.groupinfo',
  permission: 'all',
  cooldown: 3,

  async execute({ groupMetadata, from, reply }) {
    if (!groupMetadata) {
      return await reply(formatError('Unable to retrieve group metadata.'));
    }

    const admins = groupMetadata.participants.filter(p => p.admin).map(p => `@${p.id.split('@')[0]}`);
    const creationDate = new Date(groupMetadata.creation * 1000).toLocaleDateString('en-GB');

    const lines = [
      `👥 *Group Name:* ${groupMetadata.subject}`,
      `🆔 *Group ID:* \`${from}\``,
      `👑 *Owner:* @${groupMetadata.owner ? groupMetadata.owner.split('@')[0] : 'Unknown'}`,
      `📅 *Created On:* ${creationDate}`,
      `👤 *Total Members:* ${groupMetadata.participants.length}`,
      `🛡️ *Total Admins:* ${admins.length}`,
      '',
      `📝 *Description:*`,
      `> ${groupMetadata.desc || 'No group description set.'}`
    ];

    await reply(formatCard('GROUP METADATA', lines));
  }
};
