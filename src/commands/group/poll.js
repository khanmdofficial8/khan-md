const { formatError } = require('../../helpers/formatters');

module.exports = {
  name: 'poll',
  description: 'Create an interactive native WhatsApp poll in the group',
  category: 'group',
  isGroupOnly: true,
  aliases: ['createpoll', 'vote'],
  usage: '.poll Question | Option 1 | Option 2 | Option 3',
  permission: 'all',
  cooldown: 4,

  async execute({ text, sock, from, reply }) {
    if (!text || !text.includes('|')) {
      return await reply(formatError('Usage: *.poll Question | Option 1 | Option 2 | Option 3*\nExample: *.poll Best language? | JavaScript | Python | Rust*'));
    }

    const parts = text.split('|').map(s => s.trim()).filter(Boolean);
    const question = parts[0];
    const options = parts.slice(1);

    if (options.length < 2) {
      return await reply(formatError('A poll requires at least 2 voting options.'));
    }

    try {
      await sock.sendMessage(from, {
        poll: {
          name: question,
          values: options.slice(0, 10),
          selectableCount: 1
        }
      });
    } catch (err) {
      await reply(formatError(`Failed to create poll: ${err.message}`));
    }
  }
};
