const { unwrap, getContextInfo } = require('../../helpers/mediaUtils');
const { formatCard } = require('../../helpers/formatters');

const hashPreview = (value) => {
  try {
    return Buffer.from(value).toString('hex').slice(0, 24);
  } catch (e) {
    return null;
  }
};

const formatTs = (value) => {
  const num = Number(value);
  if (!num) return null;
  const ms = num < 100000000000 ? num * 1000 : num;
  return new Date(ms).toLocaleString('en-GB');
};

module.exports = {
  name: 'device',
  description: 'Show device-related metadata that is actually present in the message',
  category: 'utility',
  aliases: ['devinfo'],
  usage: '.device',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, reply, rawMessage, isGroup }) {
    const { inner } = unwrap(rawMessage && rawMessage.message);
    const ctx = getContextInfo(rawMessage && rawMessage.message);
    const deviceMetadata = inner.messageContextInfo?.deviceListMetadata
      || (rawMessage && rawMessage.message && rawMessage.message.messageContextInfo?.deviceListMetadata)
      || null;

    const lines = [
      `🤖 *Bot Device JID:* \`${sock.user?.id || 'unknown'}\``,
      `👤 *Sender JID:* \`${(rawMessage && rawMessage.key && (rawMessage.key.participant || rawMessage.key.remoteJid)) || 'unknown'}\``,
      `📨 *Sent By Me:* ${rawMessage?.key?.fromMe ? 'yes' : 'no'}`,
      `👥 *Chat Type:* ${isGroup ? 'Group' : 'Private'}`
    ];

    if (ctx && ctx.deviceSentMessage && ctx.deviceSentMessage.destinationJid) {
      lines.push(`📮 *Device Sent To:* \`${ctx.deviceSentMessage.destinationJid}\``);
    }

    if (deviceMetadata) {
      lines.push('', '📡 *Device List Metadata:*');
      const senderHash = hashPreview(deviceMetadata.senderKeyHash);
      const recipientHash = hashPreview(deviceMetadata.recipientKeyHash);
      const senderTs = formatTs(deviceMetadata.senderTimestamp);
      const recipientTs = formatTs(deviceMetadata.recipientTimestamp);
      if (senderHash) lines.push(`🔑 *Sender Key Hash:* \`${senderHash}\``);
      if (recipientHash) lines.push(`🔑 *Recipient Key Hash:* \`${recipientHash}\``);
      if (senderTs) lines.push(`⏱️ *Sender Timestamp:* ${senderTs}`);
      if (recipientTs) lines.push(`⏱️ *Recipient Timestamp:* ${recipientTs}`);
    } else {
      lines.push('', '_No device metadata is present in this message._');
    }

    await reply(formatCard('DEVICE INFO', lines));
  }
};
