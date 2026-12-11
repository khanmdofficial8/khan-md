const { formatCard } = require('../../helpers/formatters');

// Map of action descriptions and emojis
const ACTIONS = {
  hug: { emoji: '🤗', action: 'warmly hugged' },
  kiss: { emoji: '💋', action: 'gave a sweet kiss to' },
  slap: { emoji: '👋', action: 'slapped across the room' },
  pat: { emoji: '🥰', action: 'gently patted on the head' },
  dance: { emoji: '💃', action: 'started dancing joyfully with' },
  highfive: { emoji: '✋', action: 'gave a high five to' },
  cry: { emoji: '😭', action: 'burst into tears in front of' },
  wink: { emoji: '😉', action: 'playfully winked at' }
};

module.exports = {
  name: 'hug',
  description: 'Hug someone warmly with love (also provides: .kiss, .slap, .pat, .dance, .highfive, .cry, .wink)',
  category: 'fun',
  aliases: ['kiss', 'slap', 'pat', 'dance', 'highfive', 'cry', 'wink'],
  usage: '.hug @user (or .slap, .kiss, etc.)',
  permission: 'all',
  cooldown: 2,

  async execute({ command, text, senderNumber, reply }) {
    const act = ACTIONS[command] || ACTIONS.hug;
    const target = text && text.trim() ? text.trim() : 'everyone in the chat';

    const lines = [
      `${act.emoji} *@${senderNumber}* ${act.action} *${target}*!`
    ];

    await reply(formatCard(`ROLEPLAY ACTION ${act.emoji}`, lines));
  }
};
