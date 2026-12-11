const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'aisearch',
  description: 'AI-synthesized research answer for any question',
  category: 'ai',
  aliases: ['research', 'intel'],
  usage: '.aisearch [query]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const query = (text || '').trim();
    if (!query) {
      return await reply(formatError('Please enter a research question.\nExample: *.aisearch What are the latest discoveries on Mars?*'));
    }

    try {
      const prompt = `Provide an authoritative, well-structured research answer with key takeaways for:\n\n${query}`;
      const result = await geminiService.generateText(prompt);

      const lines = [
        `🔍 *Research Query:* "${query}"`,
        '',
        result
      ];

      await reply(formatCard('AI DEEP RESEARCH', lines));
    } catch (err) {
      await reply(formatError(`Failed to complete research: ${err.message}`));
    }
  }
};
