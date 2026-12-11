const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'code',
  description: 'Generate, debug, or optimize programming code in any language',
  category: 'ai',
  aliases: ['program', 'coder', 'developerai'],
  usage: '.code [programming query or problem]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a coding request.\nExample: *.code Write a Node.js function to reverse a string*'));
    }

    try {
      const prompt = `You are a senior software architect. Provide clean, well-commented code and a brief explanation for:\n\n${query}`;
      const result = await geminiService.generateText(prompt);

      await reply(formatCard('CODE ARCHITECT', [result]));
    } catch (err) {
      await reply(formatError(`Failed to generate code: ${err.message}`));
    }
  }
};
