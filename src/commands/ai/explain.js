const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'explain',
  description: 'Explain complex concepts in simple, easy-to-understand terms',
  category: 'ai',
  aliases: ['eli5', 'simplify'],
  usage: '.explain [topic or concept]',
  permission: 'all',
  cooldown: 3,

  async execute({ text, reply }) {
    const topic = (text || '').trim();
    if (!topic) {
      return await reply(formatError('Please provide a concept to explain.\nExample: *.explain Blockchain* or *.explain Quantum Entanglement*'));
    }

    try {
      const prompt = `Explain the following topic simply, as if explaining to a curious student with clear analogies:\n\n${topic}`;
      const result = await geminiService.generateText(prompt);

      const lines = [
        `💡 *Topic:* ${topic}`,
        '',
        result
      ];

      await reply(formatCard('CONCEPT EXPLANATION', lines));
    } catch (err) {
      await reply(formatError(`Failed to explain concept: ${err.message}`));
    }
  }
};
