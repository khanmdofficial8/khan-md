/**
 * KHAN MD - Image Helpers
 * AI image generation (Pollinations) and real photo search (Pinterest with
 * Openverse / Wikimedia fallbacks). Every candidate is downloaded and validated
 * before it is returned, so callers only ever send real image bytes.
 */

const axios = require('axios');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MIN_IMAGE_BYTES = 4 * 1024;

async function fetchImageBuffer(url, { timeout = 60000 } = {}) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout,
    maxRedirects: 5,
    headers: { 'User-Agent': UA, Accept: 'image/*,*/*' }
  });
  const buffer = Buffer.from(res.data || []);
  const contentType = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!contentType.startsWith('image/')) {
    throw new Error(`service returned ${contentType || 'unknown content'} instead of an image`);
  }
  if (buffer.length < MIN_IMAGE_BYTES) {
    throw new Error('the downloaded image is empty or too small');
  }
  return { buffer, mimetype: contentType };
}

/**
 * Generates an AI image for `prompt` using the public Pollinations endpoint.
 */
async function generateImage(prompt) {
  const seed = Math.floor(Math.random() * 1e6);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?seed=${seed}&width=1024&height=1024&nologo=true`;
  const image = await fetchImageBuffer(url, { timeout: 90000 });
  return { ...image, sourceUrl: url };
}

function extractPinterestImages(html) {
  const matches = String(html).match(/https:\/\/i\.pinimg\.com\/(?:originals|736x|564x)\/[^\s"'<>\\]+\.(?:jpg|jpeg|png|webp)/g) || [];
  return [...new Set(matches.map((u) => u.replace(/\\u002f/g, '/').replace(/\\\//g, '/')))];
}

async function searchPinterest(query) {
  const targetUrl = /^https?:\/\/.*pinterest\./i.test(query)
    ? query
    : `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`;
  const res = await axios.get(targetUrl, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    timeout: 15000
  });
  return extractPinterestImages(res.data).slice(0, 15);
}

async function searchOpenverse(query) {
  const res = await axios.get('https://api.openverse.org/v1/images/', {
    params: { q: query, page_size: 10 },
    headers: { 'User-Agent': UA },
    timeout: 15000
  });
  const results = Array.isArray(res.data?.results) ? res.data.results : [];
  return results
    .map((r) => r.url)
    .filter((u) => typeof u === 'string' && /^https?:\/\//.test(u))
    .slice(0, 10);
}

async function searchWikimedia(query) {
  const res = await axios.get('https://commons.wikimedia.org/w/api.php', {
    params: {
      action: 'query',
      generator: 'search',
      gsrnamespace: 6,
      gsrsearch: query,
      gsrlimit: 10,
      prop: 'imageinfo',
      iiprop: 'url|mime',
      iiurlwidth: 1600,
      format: 'json',
      origin: '*'
    },
    headers: { 'User-Agent': UA },
    timeout: 15000
  });
  const pages = res.data?.query?.pages || {};
  return Object.values(pages)
    .map((p) => p.imageinfo?.[0])
    .filter((info) => info && /^image\/(jpeg|png|webp)$/.test(info.mime || ''))
    .map((info) => info.thumburl || info.url)
    .filter(Boolean)
    .slice(0, 10);
}

/**
 * Searches for real, downloadable photo URLs. Tries Pinterest first (the
 * project's existing source), then Openverse and Wikimedia Commons.
 *
 * @param {string} query
 * @returns {Promise<{ urls: string[], source: string }>}
 */
async function searchPhotos(query) {
  const sources = [
    ['pinterest', () => searchPinterest(query)],
    ['openverse', () => searchOpenverse(query)],
    ['wikimedia', () => searchWikimedia(query)]
  ];
  const urls = [];
  const used = [];
  const errors = [];
  for (const [name, fn] of sources) {
    if (urls.length >= 8) break;
    try {
      const found = await fn();
      if (found.length) {
        used.push(name);
        for (const url of found) {
          if (!urls.includes(url)) urls.push(url);
        }
      }
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }
  if (urls.length === 0) {
    throw new Error(errors.length ? `no photo sources responded (${errors.join('; ')})` : 'no photos found');
  }
  return { urls: urls.slice(0, 15), source: used.join(' + ') };
}

/**
 * Downloads up to `limit` photos from `urls`, skipping any that fail validation.
 *
 * @param {string[]} urls
 * @param {number} [limit]
 * @returns {Promise<Array<{ buffer: Buffer, mimetype: string, sourceUrl: string }>>}
 */
async function downloadPhotos(urls, limit = 3) {
  const photos = [];
  for (const url of urls) {
    if (photos.length >= limit) break;
    try {
      const image = await fetchImageBuffer(url, { timeout: 30000 });
      photos.push({ ...image, sourceUrl: url });
    } catch (e) {
      // Try the next candidate; one dead link must not fail the search.
    }
  }
  return photos;
}

module.exports = {
  fetchImageBuffer,
  generateImage,
  searchPhotos,
  downloadPhotos
};
