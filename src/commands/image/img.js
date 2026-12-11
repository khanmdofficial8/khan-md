const { formatError } = require('../../helpers/formatters');
const { generateImage } = require('../../helpers/imageSearchUtils');
const config = require('../../config/config');

module.exports = {
  name: 'img',
  description: 'Generate an AI image from a text prompt',
  category: 'media',
  aliases: ['image', 'aiimage', 'imgai'],
  usage: '.img [prompt] (e.g. .img neon cyberpunk city at night)',
  permission: 'all',
  cooldown: 5,

  async execute({ text, sock, from, rawMessage, reply }) {
    const prompt = (text || '').trim();
    if (!prompt) {
      return await reply(formatError('Please describe the image you want.\nExample: *.img golden lion in a storm, cinematic 8k*'));
    }
    if (prompt.length > 800) {
      return await reply(formatError('That prompt is too long. Keep it under 800 characters.'));
    }

    try {
      const { buffer, mimetype } = await generateImage(prompt);
      const caption = `╭━━━〔 AI IMAGE 〕━━━╮\n┃ 🎨 *Prompt:* ${prompt}\n┃ 🖼️ *Size:* 1024×1024\n╰━━━━━━━━━━━━━━━━━━━╯\n\n${config.branding}`;
      await sock.sendMessage(from, { image: buffer, mimetype, caption }, { quoted: rawMessage });
    } catch (err) {
      await reply(formatError(`Image generation failed: ${err.message}\n\nTry again with a different prompt.`));
    }
  }
};
