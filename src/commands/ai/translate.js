const axios = require('axios');
const { formatCard, formatError } = require('../../helpers/formatters');
const geminiService = require('../../services/geminiService');

module.exports = {
  name: 'translate',
  description: 'Translate text to Urdu, English, Arabic, Spanish, etc.',
  category: 'ai',
  aliases: ['tr', 'tarjuma'],
  usage: '.translate [lang_code] [text] (e.g. .translate ur Hello friend or .translate en Aap kaise hain)',
  permission: 'all',
  cooldown: 2,

  async execute({ args, reply }) {
    if (args.length < 2) {
      return await reply(formatError('Usage: *.translate <lang_code> <text>*\nExample: *.translate ur Good morning* or *.translate en Shukriya*'));
    }

    const targetLang = args[0].toLowerCase();
    const sourceText = args.slice(1).join(' ');

    try {
      let translated = '';
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(sourceText)}`;
        const res = await axios.get(url, { timeout: 5000 });
        if (Array.isArray(res.data?.[0])) {
          translated = res.data[0].map(item => item[0]).join('').trim();
        }
      } catch (e) {
        // Fallback to Gemini API when Google Translate rate-limits (429)
      }

      if (!translated) {
        translated = await geminiService.generateText(
          `Translate the following text into language "${targetLang}". Return ONLY the translated text without quotes or explanations:\n\n${sourceText}`
        );
      }

      const lines = [
        `📝 *Original:* ${sourceText}`,
        `🌐 *Target Language:* ${targetLang.toUpperCase()}`,
        `✨ *Translation:*`,
        `> ${translated}`
      ];

      await reply(formatCard('TRANSLATION ENGINE', lines));
    } catch (err) {
      await reply(formatError(`Translation error: ${err.message}`));
    }
  }
};
