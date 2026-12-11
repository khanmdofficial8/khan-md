const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'analyze',
  description: 'Deep analytical breakdown of arguments, decisions, or text',
  category: 'ai',
  aliases: ['analysis', 'critique'],
  usage: '.analyze [scenario or text]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const input = (text || '').trim();
    if (!input) {
      return await reply(formatError('Please provide content to analyze.\nExample: *.analyze Should a startup prioritize marketing or product quality first?*'));
    }

    try {
      const prompt = `Perform a balanced, critical pros-and-cons analysis with a conclusive recommendation for:\n\n${input}`;
      const result = await geminiService.generateText(prompt);

      await reply(formatCard('ANALYTICAL BREAKDOWN', [result]));
    } catch (err) {
      await reply(formatError(`Failed to perform analysis: ${err.message}`));
    }
  }
};
