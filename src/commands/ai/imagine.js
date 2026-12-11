const { formatError } = require('../../helpers/formatters');
const config = require('../../config/config');

module.exports = {
  name: 'imagine',
  description: 'Generate photorealistic AI imagery from a text description',
  category: 'ai',
  aliases: ['dalle', 'generateimg', 'art'],
  usage: '.imagine [prompt] (e.g. .imagine cybernetic lion in neon city)',
  permission: 'all',
  cooldown: 5,

  async execute({ text, sock, from, rawMessage, reply }) {
    const prompt = (text || '').trim();
    if (!prompt) {
      return await reply(formatError('Please describe the image you want to create.\nExample: *.imagine futuristic sports car in rain 8k*'));
    }

    try {
      const seed = Math.floor(Math.random() * 100000);
      const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?seed=${seed}&width=1024&height=1024&nologo=true`;

      const caption = `╭━━━〔 AI ARTWORK 〕━━━╮\n┃ 🎨 Prompt: ${prompt}\n╰━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`;

      await sock.sendMessage(from, {
        image: { url: imageUrl },
        caption
      }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(`Failed to generate AI image: ${err.message}`));
    }
  }
};
