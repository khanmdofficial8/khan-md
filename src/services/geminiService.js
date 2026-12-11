/**
 * KHAN MD — Gemini AI Integration Service
 * Developer: MOAZZAM
 *
 * Uses GEMINI_API_KEY from environment variables (.env) via config.geminiApiKey.
 * Verified supported models: gemini-3.5-flash-lite, gemini-flash-lite-latest.
 */

const axios = require('axios');
const config = require('../config/config');

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

class GeminiService {
  /**
   * Formats Gemini / network errors into clear, safe messages (never exposes API key)
   */
  formatGeminiError(err) {
    const status = err.response?.status;
    const apiMsg = err.response?.data?.error?.message || '';

    if (status === 400 || status === 401 || status === 403) {
      if (apiMsg.toLowerCase().includes('api key')) {
        return new Error('Invalid or unauthorized GEMINI_API_KEY. Please check your .env configuration.');
      }
      return new Error(`Gemini API authorization error (${status}).`);
    }
    if (status === 429) {
      return new Error('Gemini API rate limit / quota exceeded (429). Please wait a moment and try again.');
    }
    if (status === 404) {
      return new Error('Configured Gemini model is currently unavailable (404).');
    }
    if (err.code === 'ECONNABORTED' || (err.message && err.message.toLowerCase().includes('timeout'))) {
      return new Error('AI request timed out. Please try again.');
    }
    return new Error(apiMsg || err.message || 'AI service unavailable.');
  }

  /**
   * Generates a response from Gemini API (with optional conversation history)
   * @param {string} prompt
   * @param {object} options - { systemInstruction?: string, history?: Array<{role: string, parts: Array}>, timeoutMs?: number }
   * @returns {Promise<string>}
   */
  async generateText(prompt, options = {}) {
    const apiKey = config.geminiApiKey || process.env.GEMINI_API_KEY || '';
    const timeoutMs = options.timeoutMs || 15000;

    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured in .env.');
    }

    const contents = [];
    if (Array.isArray(options.history) && options.history.length > 0) {
      for (const turn of options.history) {
        if (turn && turn.role && Array.isArray(turn.parts)) {
          contents.push(turn);
        }
      }
    }
    contents.push({ role: 'user', parts: [{ text: prompt }] });

    const body = { contents };
    if (options.systemInstruction) {
      body.systemInstruction = {
        parts: [{ text: options.systemInstruction }]
      };
    }

    let lastErr = null;
    for (const model of GEMINI_MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await axios.post(url, body, {
          headers: { 'Content-Type': 'application/json' },
          timeout: timeoutMs
        });

        const text = res.data?.candidates?.[0]?.content?.parts
          ?.map(p => p.text || '')
          .join('')
          .trim();

        if (text) {
          return text;
        }
      } catch (err) {
        lastErr = err;
        const status = err.response?.status;
        // Do not retry other models on invalid key or quota exhaustion
        if (status === 401 || status === 403 || status === 429) {
          break;
        }
      }
    }

    throw this.formatGeminiError(lastErr || new Error('Empty response from Gemini API.'));
  }
}

module.exports = new GeminiService();
