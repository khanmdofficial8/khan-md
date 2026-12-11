const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'summarize',
  description: 'Summarize long texts, essays, or articles into key points',
  category: 'ai',
  aliases: ['summary', 'tldr'],
  usage: '.summarize [long text]',
  permission: 'all',
  cooldown: 4,

  async execute({ text, reply }) {
    const content = (text || '').trim();
    if (!content || content.length < 30) {
      return await reply(formatError('Please provide a paragraph with at least 30 characters to summarize.'));
    }

    try {
      const prompt = `Summarize the following text into 3-4 clear, high-impact bullet points:\n\n${content}`;
      const result = await geminiService.generateText(prompt);

      const lines = [
        `📄 *Original Length:* ${content.length} characters`,
        '',
        `📌 *Key Summary:*`,
        result
      ];

      await reply(formatCard('AI TEXT SUMMARY', lines));
    } catch (err) {
      await reply(formatError(`Failed to generate summary: ${err.message}`));
    }
  }
};
