const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');
const db = require('../../database/index');

module.exports = {
  name: 'ai',
  description: 'Converse with KHAN MD AI intelligence model',
  category: 'ai',
  aliases: ['gpt', 'gemini', 'ask', 'bot'],
  usage: '.ai [your question or message]',
  permission: 'all',
  cooldown: 3,

  async execute({ text, senderNumber, reply }) {
    const prompt = (text || '').trim();
    if (!prompt) {
      return await reply(formatError('Please ask something!\nExample: *.ai Explain how Baileys works in Node.js*'));
    }

    try {
      const user = senderNumber ? db.getUser(senderNumber) : { aiHistory: [] };
      const history = Array.isArray(user.aiHistory) ? user.aiHistory.slice(-10) : [];

      const aiText = await geminiService.generateText(prompt, { history });

      if (senderNumber) {
        db.updateUser(senderNumber, u => {
          const prev = Array.isArray(u.aiHistory) ? u.aiHistory : [];
          u.aiHistory = [
            ...prev,
            { role: 'user', parts: [{ text: prompt }] },
            { role: 'model', parts: [{ text: aiText }] }
          ].slice(-12);
        });
      }

      return await reply(formatCard('KHAN MD AI', [aiText]));
    } catch (err) {
      return await reply(formatError(err.message));
    }
  }
};
