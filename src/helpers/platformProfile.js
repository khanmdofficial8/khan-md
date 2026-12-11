const { Browsers } = require('@whiskeysockets/baileys');
const logger = require('./logger');

// WA_PLATFORM: web (default — Browsers.ubuntu('Chrome'), works for both QR & Pairing Code
// on Personal WhatsApp & WhatsApp Business), macos, windows.
// android/smb_android/ios are experimental in Baileys and often rejected by WhatsApp (516/428).
const PLATFORM_PROFILES = {
  web: () => Browsers.ubuntu('Chrome'),
  macos: () => Browsers.macOS('Chrome'),
  windows: () => Browsers.windows('Chrome'),
  android: () => Browsers.android('13'),
  smb_android: () => ['13', 'SMB_ANDROID', ''],
  ios: () => ['iOS', 'IOS_PHONE', '']
};

/**
 * Resolves the companion browser profile for a session.
 * Phone-class companions (android/ios) are rejected by WhatsApp during linking,
 * so unpaired sessions always link as web; the requested profile is used only
 * after credentials are registered.
 */
const resolveBrowserConfig = (creds, isPairedCreds) => {
  const requested = (process.env.WA_PLATFORM || 'web').toLowerCase();
  if (!PLATFORM_PROFILES[requested]) {
    logger.warn(`Unknown WA_PLATFORM "${requested}", falling back to "web". Supported: ${Object.keys(PLATFORM_PROFILES).join(', ')}`);
  }

  let mode = PLATFORM_PROFILES[requested] ? requested : 'web';
  const paired = typeof isPairedCreds === 'function' ? isPairedCreds(creds) : Boolean(creds);
  if ((mode === 'android' || mode === 'smb_android' || mode === 'ios') && !paired) {
    mode = 'web';
  }
  return { mode, browser: factoryFor(mode), requested };
};

const factoryFor = (mode) => (PLATFORM_PROFILES[mode] || PLATFORM_PROFILES.web)();

module.exports = { PLATFORM_PROFILES, resolveBrowserConfig };
