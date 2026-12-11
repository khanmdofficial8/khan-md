const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'caption',
  description: 'Generate engaging social media captions and hashtags',
  category: 'ai',
  aliases: ['captions', 'postcaption'],
  usage: '.caption [topic or mood]',
  permission: 'all',
  cooldown: 3,

  async execute({ text, reply }) {
    const topic = (text || '').trim();
    if (!topic) {
      return await reply(formatError('Please provide a topic or theme for the caption.\nExample: *.caption Sunset on the beach* or *.caption New coding milestone*'));
    }

    try {
      const prompt = `Generate 3 catchy Instagram/WhatsApp captions with suitable emojis and 5 trending hashtags for:\n\n${topic}`;
      const result = await geminiService.generateText(prompt);

      const lines = [
        `📸 *Topic:* "${topic}"`,
        '',
        result
      ];

      await reply(formatCard('CREATIVE CAPTIONS', lines));
    } catch (err) {
      await reply(formatError(`Failed to generate captions: ${err.message}`));
    }
  }
};
