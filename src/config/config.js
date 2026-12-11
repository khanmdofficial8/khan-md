const path = require('path');
const os = require('os');
const dotenv = require('dotenv');

// Load .env if present
dotenv.config();

const getLocalNetworkIp = () => {
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) {
          return net.address;
        }
      }
    }
  } catch (e) {}
  return 'localhost';
};

const parseOwnerNumbers = (raw) => {
  if (!raw) return ['923447363056', '923000000000'];
  return raw
    .split(',')
    .map(num => num.replace(/[^0-9]/g, '').trim())
    .filter(Boolean);
};

const config = {
  // Official Project Identity
  botName: process.env.BOT_NAME || 'KHAN MD BOT',
  developerName: process.env.DEVELOPER_NAME || 'MOAZZAM',
  version: process.env.VERSION || '1.0.0',
  branding: process.env.BRANDING || '> *KHAN MD BOT*     *POWERED BY MOAZZAM*',

  // Owner & Access
  ownerNumbers: parseOwnerNumbers(process.env.OWNER_NUMBERS),
  prefix: process.env.PREFIX || '.',
  mode: (process.env.MODE || 'public').toLowerCase(), // 'public' or 'private'

  // Sessions, Ports & Paths
  sessionDir: path.resolve(process.cwd(), process.env.SESSION_DIR || './auth'),

  // Multi-user pairing sessions (.pair / .dispair). Point USER_SESSIONS_DIR at a
  // persistent volume on hosting so linked users survive redeploys.
  userSessionsDir: path.resolve(process.cwd(), process.env.USER_SESSIONS_DIR || './auth_sessions'),
  maxUserSessions: parseInt(process.env.MAX_USER_SESSIONS || '50', 10),
  maxSessionConnects: parseInt(process.env.MAX_SESSION_CONNECTS || '3', 10),
  pairTimeoutMs: parseInt(process.env.PAIR_TIMEOUT_MS || String(2 * 60 * 1000), 10),
  commandsDir: path.resolve(__dirname, '../commands'),
  dataDir: path.resolve(process.cwd(), './data'),
  welcomeStickerPath: path.resolve(process.cwd(), process.env.WELCOME_STICKER_PATH || './assets/welcome_sticker.webp'),
  welcomeImagePath: path.resolve(process.cwd(), process.env.WELCOME_IMAGE_PATH || './assets/welcome_image.jpg'),
  port: parseInt(process.env.PORT || '3000', 10),

  // Engine Settings
  commandCooldown: parseInt(process.env.COMMAND_COOLDOWN || '3', 10),
  logLevel: process.env.LOG_LEVEL || 'silent',

  // API Keys (Optional/Configurable)
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openAiApiKey: process.env.OPENAI_API_KEY || '',
  ipinfoToken: process.env.IPINFO_TOKEN || '',

  // Official WhatsApp Channel Promotion Configuration
  channelName: process.env.CHANNEL_NAME || 'KHAN MD OFFICIAL CHANNEL',
  channelUrl: process.env.CHANNEL_URL || 'https://whatsapp.com/channel/0029Vb92kTaDjiOee0phEv3N',
  channelJid: process.env.CHANNEL_JID || '120363433034449857@newsletter',
  channelButtonText: process.env.CHANNEL_BUTTON_TEXT || 'VIEW CHANNEL',

  // Tracking URL Configuration
  localIp: getLocalNetworkIp(),
  trackingBaseUrl: process.env.TRACKING_BASE_URL || process.env.SERVER_URL || `http://${getLocalNetworkIp()}:${parseInt(process.env.PORT || '3000', 10)}`,

  // Cloudflare Workers & Custom Domain Configuration (Free Tier Compatible)
  cloudflareApiToken: process.env.CLOUDFLARE_API_TOKEN || '',
  cloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID || '',
  cloudflareZoneId: process.env.CLOUDFLARE_ZONE_ID || '',
  cloudflareWorkerName: process.env.CLOUDFLARE_WORKER_NAME || 'go',
  cloudflareKvId: process.env.CLOUDFLARE_KV_ID || 'ad2eab51ca934964b6f6995c51d9c1cf',
  cloudflareAccountSubdomain: process.env.CLOUDFLARE_ACCOUNT_SUBDOMAIN || 'khanmd.workers.dev',
  cloudflareWorkerSubdomain: process.env.CLOUDFLARE_WORKER_SUBDOMAIN || `${process.env.CLOUDFLARE_WORKER_NAME || 'go'}.${process.env.CLOUDFLARE_ACCOUNT_SUBDOMAIN || 'khanmd.workers.dev'}`,
  customDomain: process.env.CUSTOM_DOMAIN || `${process.env.CLOUDFLARE_WORKER_NAME || 'go'}.${process.env.CLOUDFLARE_ACCOUNT_SUBDOMAIN || 'khanmd.workers.dev'}`,
  defaultDomainMode: (process.env.DEFAULT_DOMAIN_MODE || 'redirect').toLowerCase(), // 'redirect' or 'proxy'

  // Multi-User Website Hosting System Configuration
  hostingApiSecret: process.env.HOSTING_API_SECRET || '',
  hostingBaseUrl: process.env.HOSTING_BASE_URL || 'https://go.khanmd.workers.dev',
  cloudflareSitesMetadataKvId: process.env.CLOUDFLARE_SITES_METADATA_KV_ID || 'b4a37b6b3b0a4e5b8f5ec3145d1bbb86',
  cloudflareSitesFilesKvId: process.env.CLOUDFLARE_SITES_FILES_KV_ID || '7b6880dea6b64fea9f92d1f423819f06',
  cloudflareR2Bucket: process.env.CLOUDFLARE_R2_BUCKET || 'khan-md-sites',
  maxFilesPerUser: 3,
  maxStoragePerUser: 4 * 1024 * 1024, // 4 MB in bytes
  hostingDurationDays: 30,
  hostingDurationMs: 30 * 24 * 60 * 60 * 1000, // 30 days in milliseconds

  // Web Platform Security, Multi-User Portal & Sharding
  adminApiToken: process.env.ADMIN_API_TOKEN || '',
  workerId: process.env.WORKER_ID || '',
  corsOrigins: process.env.CORS_ORIGINS || '',
  publicPairingEnabled: process.env.PUBLIC_PAIRING_ENABLED !== 'false',
  webPairRateLimitPerIp: parseInt(process.env.WEB_PAIR_RATE_LIMIT || '10', 10),
  auditLogPath: path.resolve(process.cwd(), process.env.AUDIT_LOG_PATH || './temp/security-audit.log'),

  // Official Command Categories & Their Menu Commands
  categories: [
    { id: 'main', name: 'Main Menu', menuCmd: 'mainmenu', icon: '🌟' },
    { id: 'utility', name: 'Utility & Tools', menuCmd: 'utilitymenu', icon: '🛠️' },
    { id: 'cyber', name: 'Cyber Menu', menuCmd: 'cybermenu', icon: '💻' },
    { id: 'ai', name: 'Artificial Intelligence', menuCmd: 'aimenu', icon: '🤖' },
    { id: 'music', name: 'Music & Audio', menuCmd: 'musicmenu', icon: '🎵' },
    { id: 'download', name: 'Media Downloader', menuCmd: 'downloadmenu', icon: '📥' },
    { id: 'media', name: 'Media Menu', menuCmd: 'mediamenu', icon: '🎬' },
    { id: 'group', name: 'Group Management', menuCmd: 'groupmenu', icon: '👥' },
    { id: 'security', name: 'Group Security & Protection', menuCmd: 'securitymenu', icon: '🛡️' },
    { id: 'fun', name: 'Fun & Entertainment', menuCmd: 'funmenu', icon: '🎉' },
    { id: 'automation', name: 'Automation', menuCmd: 'automenu', icon: '⚙️' }
  ]
};

module.exports = config;
