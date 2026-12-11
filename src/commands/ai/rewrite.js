const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'rewrite',
  description: 'Rewrite text professionally, politely, or creatively',
  category: 'ai',
  aliases: ['paraphrase', 'rephrase'],
  usage: '.rewrite [text]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const content = (text || '').trim();
    if (!content) {
      return await reply(formatError('Please provide text to rewrite.\nExample: *.rewrite i am not coming to office today*'));
    }

    try {
      const prompt = `Rewrite the following message in two distinct styles: 1) Professional / Formal, 2) Creative / Engaging:\n\n${content}`;
      const result = await geminiService.generateText(prompt);

      await reply(formatCard('AI REWRITER', [result]));
    } catch (err) {
      await reply(formatError(`Failed to rewrite text: ${err.message}`));
    }
  }
};
