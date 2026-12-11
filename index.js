const fs = require('fs');
const os = require('os');
const path = require('path');
const logger = require('./src/helpers/logger');
const config = require('./src/config/config');
const pluginLoader = require('./src/core/pluginLoader');
const { connectToWhatsApp } = require('./src/core/connection');
const { startWebServer } = require('./src/web/server');
const sessionManager = require('./src/services/userSessionManager');

// --- Single-instance guard -------------------------------------------------
// Competing sockets from two bot copies (even in different folders) log the same
// WhatsApp device out with a 440 conflict, which then 401s. The lock is therefore
// machine-wide, not folder-wide.
const lockSuffix = config.workerId ? `-${String(config.workerId).replace(/[^a-zA-Z0-9_-]/g, '')}` : '';
const LOCK_PATH = path.join(os.tmpdir(), `khanmd-bot${lockSuffix}.lock`);

const pidAlive = (pid) => {
  if (!pid || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const acquireSingleInstance = () => {
  fs.mkdirSync(path.dirname(LOCK_PATH), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(LOCK_PATH, String(process.pid), { flag: 'wx' });
      const release = () => {
        try {
          if (fs.readFileSync(LOCK_PATH, 'utf8').trim() === String(process.pid)) fs.unlinkSync(LOCK_PATH);
        } catch (e) {
          // Lock already gone.
        }
      };
      process.on('exit', release);
      process.on('SIGBREAK', () => process.exit(0));
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') {
        logger.error(`Failed to create lock file: ${e.message}`);
        return false;
      }
      try {
        const pid = parseInt(fs.readFileSync(LOCK_PATH, 'utf8').trim(), 10);
        if (pidAlive(pid)) {
          logger.error(`Another KHAN MD instance is already running (PID ${pid}). Exiting to protect the WhatsApp session.`);
          return false;
        }
        // Stale lock from a crashed process — remove and retry once.
        fs.unlinkSync(LOCK_PATH);
      } catch (readErr) {
        // Lock disappeared between EEXIST and read; retry.
      }
    }
  }
  return false;
};

if (!acquireSingleInstance()) {
  process.exit(3);
}

// Catch uncaught exceptions to prevent unexpected crashes
process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.message}`, err);
});

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled Rejection: ${reason}`);
});

const bootstrap = async () => {
  try {
    // Display branding banner
    logger.banner();
    logger.info('Initializing KHAN MD Bot Engine...');

    // Load modular plugins
    pluginLoader.loadAll();

    // Start Web Pairing Dashboard
    await startWebServer(config.port);

    // Establish WhatsApp connection
    await connectToWhatsApp();

    // Resume linked user sessions in the background (paired credentials only)
    sessionManager.startAll().catch((err) => {
      logger.error(`Failed to restore user sessions: ${err.message}`);
    });
  } catch (err) {
    logger.error(`Fatal error during startup: ${err.message}`, err);
    process.exit(1);
  }
};

bootstrap();
