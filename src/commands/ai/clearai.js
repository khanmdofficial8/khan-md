const { formatCard } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'clearai',
  description: 'Reset and wipe your active conversational AI history',
  category: 'ai',
  aliases: ['resetai', 'wipeai'],
  usage: '.clearai',
  permission: 'all',
  cooldown: 2,

  async execute({ senderNumber, reply }) {
    db.updateUser(senderNumber, u => {
      u.aiHistory = [];
    });

    const lines = [
      `🧹 *AI Conversation Memory Reset!*`,
      '',
      `Your previous context and chat history have been cleared.`,
      `You can now start a fresh conversation with *.ai*!`
    ];

    await reply(formatCard('AI MEMORY FLUSH', lines));
  }
};
