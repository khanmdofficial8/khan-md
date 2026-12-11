# KHAN MD — API SETUP & CREDENTIALS GUIDE
### POWERED BY MOAZZAM

This guide documents the API integrations supported by KHAN MD. Most features work out-of-the-box using free, public endpoints. Advanced AI features optionally support custom API keys.

---

## 1. Google Gemini AI (Recommended)
- **Used For:** `.gemini`, `.ai`, intelligent conversations, translation, code assistance.
- **Cost:** Free tier available from Google AI Studio.
- **Setup:**
  1. Visit [https://aistudio.google.com/](https://aistudio.google.com/)
  2. Sign in with your Google account and click **Get API Key**.
  3. Create an API Key in a project.
  4. Add to `.env`:
     ```env
     GEMINI_API_KEY="your_api_key_here"
     ```

## 2. OpenAI (Optional Fallback)
- **Used For:** `.gpt`
- **Setup:**
  1. Visit [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
  2. Add to `.env`:
     ```env
     OPENAI_API_KEY="your_openai_api_key"
     ```

## 3. Public Zero-Config Services (Pre-Configured)
The following integrations require **NO API KEYS** and are handled automatically by KHAN MD's built-in services:
- **Image Generation (.imagine):** Powered by Pollinations AI
- **Wikipedia (.wiki):** Official Wikipedia REST API
- **Weather (.weather):** Open-Meteo & wttr.in
- **GitHub (.github):** GitHub REST API v3
- **Dictionary (.dictionary):** Free Dictionary API
- **Anime & Manga (.anime, .manga):** Jikan REST API (MyAnimeList)
- **URL Shortener (.shorturl):** TinyURL / is.gd
- **Text-to-Speech (.tts):** Google Translate TTS engine
- **Jokes & Quotes (.joke, .quote, .fact):** Official Joke API & Quotable
