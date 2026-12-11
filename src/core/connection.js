const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Curve
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const logger = require('../helpers/logger');
const permissions = require('./permissions');
const { handleUpsertMessage } = require('./messageHandler');
const ghostService = require('../services/ghostService');
const statusService = require('../services/statusService');

let sockInstance = null;
let reconnectTimeout = null;
let connectGeneration = 0;
let isConnecting = false;
let pairingInProgress = false;
let socketCreatedAt = 0;
let saveCredsQueue = Promise.resolve();
// Tracks the last pairing-code request. Requesting a code rewrites creds.me, so
// a second request for a different number invalidates the first one (WhatsApp 401).
let lastPairingRequest = null;

// Connection diagnostics: append sanitized lifecycle events so real pairing
// failures can be diagnosed from actual WhatsApp responses, not guesses.
const CONN_DIAG_PATH = path.join(__dirname, '..', '..', 'temp', 'conn-diag.log');

function cdiag(event, data = {}) {
  try {
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data }) + '\n';
    const dir = path.dirname(CONN_DIAG_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    try {
      if (fs.statSync(CONN_DIAG_PATH).size > 2 * 1024 * 1024) fs.writeFileSync(CONN_DIAG_PATH, '');
    } catch (e) {}
    fs.appendFileSync(CONN_DIAG_PATH, line);
  } catch (e) {}
}

const maskPhone = (n) => {
  const s = String(n || '');
  return s.length > 6 ? `${s.slice(0, 4)}***${s.slice(-2)}` : s;
};

// Real-time connection state tracked for Web Dashboard
const connectionState = {
  status: 'disconnected', // 'disconnected' | 'connecting' | 'qr_ready' | 'open'
  qr: null,
  qrImage: null,
  botUser: null,
  lastError: null,
  isRegistered: false,
  connectedAt: null,
  platformMode: null,
  browserLabel: null
};

// A session is paired once Baileys stored the account identity. Pairing codes
// and QR sign-in both write creds.account; pairing-code registration also sets
// creds.registered. Either signal means the credentials must never be cleaned.
const isPairedCreds = (creds) => Boolean(creds && (creds.registered || creds.account));

// WhatsApp rejects phone-class companion hello during linking (516/428) but
// accepts it for an already-linked session — and View-Once media keys only
// reach a phone-class companion at runtime. So link as web, then reconnect as
// the requested mode. Shared with per-user sessions (platformProfile helper).
const { resolveBrowserConfig } = require('../helpers/platformProfile');

const clearReconnectTimer = () => {
  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }
};

const waitFor = async (predicate, timeoutMs) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return predicate();
};

const withTimeout = (promise, ms, label) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label || 'Operation timed out')), ms);
    })
  ]).finally(() => clearTimeout(timer));
};

// Removes listeners BEFORE ending, so the old socket's close handler can never
// schedule a reconnect for a socket we already replaced (duplicate-socket bug).
const disposeSocket = () => {
  const old = sockInstance;
  sockInstance = null;
  if (!old) return;
  try {
    old.ev.removeAllListeners();
  } catch (e) {
    // ignore cleanup error
  }
  try {
    old.end(undefined);
  } catch (e) {
    // ignore cleanup error
  }
};

// Logged-out/reset sessions are moved aside instead of deleted, so credentials
// are never irreversibly destroyed by an automatic action.
const moveSessionAside = (tag) => {
  if (!fs.existsSync(config.sessionDir)) return null;
  const stamp = Date.now();
  const target = `${config.sessionDir}_${tag}_${stamp}`;
  try {
    fs.renameSync(config.sessionDir, target);
    logger.warn(`Saved session moved to ${path.basename(target)}`);
    return target;
  } catch (renameErr) {
    // If the folder is locked (antivirus, open handle), back up creds.json
    // before removing so a valid login can always be recovered.
    const backupDir = `${config.sessionDir}_${tag}_backup_${stamp}`;
    try {
      fs.mkdirSync(backupDir, { recursive: true });
      for (const file of fs.readdirSync(config.sessionDir)) {
        fs.copyFileSync(path.join(config.sessionDir, file), path.join(backupDir, file));
      }
      logger.warn(`Session copy backed up to ${path.basename(backupDir)} before cleanup.`);
    } catch (copyErr) {
      logger.error(`Could not back up session before cleanup: ${copyErr.message}`);
    }
    logger.error(`Could not move session aside (${renameErr.message}); removing locked copy.`);
    try {
      fs.rmSync(config.sessionDir, { recursive: true, force: true });
    } catch (e) {
      // ignore cleanup error
    }
    return null;
  }
};

const scheduleReconnect = (generation, delayMs, reason) => {
  clearReconnectTimer();
  if (generation !== connectGeneration) return;
  logger.info(`${reason} — reconnecting in ${Math.round(delayMs / 1000)}s...`);
  reconnectTimeout = setTimeout(() => {
    reconnectTimeout = null;
    if (generation !== connectGeneration) return;
    connectToWhatsApp().catch((err) => logger.error(`Reconnect failed: ${err.message}`, err));
  }, delayMs);
};

/**
 * Initializes and connects to WhatsApp Multi-Device
 */
const connectToWhatsApp = async () => {
  if (isConnecting) {
    logger.warn('A connection attempt is already in progress; ignoring duplicate request.');
    return sockInstance;
  }
  isConnecting = true;

  try {
    clearReconnectTimer();
    disposeSocket();

    if (!fs.existsSync(config.sessionDir)) {
      fs.mkdirSync(config.sessionDir, { recursive: true });
    }

    connectionState.status = 'connecting';
    connectionState.lastError = null;

    // Load Multi-File Auth State
    const { state, saveCreds } = await useMultiFileAuthState(config.sessionDir);
    const safeSaveCreds = () => {
      saveCredsQueue = saveCredsQueue.then(() => saveCreds()).catch((err) => {
        logger.error(`Failed to persist credentials: ${err.message}`);
      });
      return saveCredsQueue;
    };

    const { version, isLatest } = await withTimeout(
      fetchLatestBaileysVersion(),
      5000,
      'Version fetch timed out'
    ).catch(() => ({
      version: [2, 3000, 1056491763],
      isLatest: false
    }));

    connectionState.isRegistered = isPairedCreds(state.creds);

    // Baileys' requestPairingCode reads creds.pairingEphemeralKeyPair.public; sessions
    // saved by older Baileys versions (or cleaned by old code) lack it, which
    // crashes code generation with "reading 'public'". Regenerate if missing or incomplete.
    if (!state.creds.pairingEphemeralKeyPair?.public || !state.creds.pairingEphemeralKeyPair?.private) {
      state.creds.pairingEphemeralKeyPair = Curve.generateKeyPair();
      await safeSaveCreds();
      cdiag('pairing-ephemeral-key-repaired', {});
      logger.info('Repaired missing pairingEphemeralKeyPair in saved session.');
    }

    // A pairingCode/me left on disk belongs to a dead attempt (a live attempt
    // only exists in memory on an open socket). Reconnecting with them makes
    // WhatsApp answer 401 and terminate reused pairing sockets (428), so strip
    // them at load for any session that never completed pairing.
    if (!isPairedCreds(state.creds) && (state.creds.pairingCode || state.creds.me)) {
      delete state.creds.pairingCode;
      state.creds.me = undefined;
      await safeSaveCreds();
      cdiag('stale-pairing-cleared-at-load', {});
      logger.info('Cleared stale pairing artifacts from the saved session at load.');
    }

    const { mode, browser, requested } = resolveBrowserConfig(state.creds, isPairedCreds);
    connectionState.platformMode = mode;
    connectionState.browserLabel = browser.join(' / ');

    logger.info(`Starting WhatsApp socket with Baileys v${version.join('.')} (Latest: ${isLatest})`);
    if (requested !== mode) {
      logger.info(`Companion browser: ${browser.join(' / ')} (linking mode; will switch to "${requested}" after pairing for View-Once)`);
    } else {
      logger.info(`Companion browser: ${browser.join(' / ')} (platform mode: ${mode})`);
    }
    if (mode === 'android' || mode === 'smb_android') {
      logger.info(`Phone-class companion (${mode}) — required for View-Once media.`);
    } else if (mode === 'ios') {
      logger.warn('WA_PLATFORM=ios is experimental in Baileys and may be rejected by WhatsApp.');
    }

    const generation = ++connectGeneration;
    cdiag('connect-start', { generation, mode, requested, registered: connectionState.isRegistered, browser: browser.join('/') });

    // A pairing attempt that died before registration leaves pairingCode/me in
    // creds; reconnecting with them makes WhatsApp answer 401. Clear them so the
    // next attempt starts clean — but never touch a session that already paired.
    const clearStalePairingArtifacts = async () => {
      const creds = state.creds;
      if (!creds || isPairedCreds(creds)) return;
      if (!creds.pairingCode && !creds.me && !creds.routingInfo) return;
      delete creds.pairingCode;
      creds.me = undefined;
      creds.routingInfo = undefined;
      lastPairingRequest = null;
      await safeSaveCreds();
      cdiag('pairing-artifacts-cleared', { generation });
      logger.info('Cleared stale pairing-code artifacts from the saved session.');
    };

    // Initialize Baileys Socket
    socketCreatedAt = Date.now();
    const hideOnlineOnConnect = ghostService.isHidden('hideOnline');
    cdiag('ghost-policy', { hideOnline: hideOnlineOnConnect, markOnlineOnConnect: !hideOnlineOnConnect, ghost: ghostService.getGhost() });
    const sock = makeWASocket({
      version,
      logger: pino({ level: config.logLevel }),
      printQRInTerminal: false,
      auth: state,
      // Phone-class companion (android) is required for View-Once media delivery.
      // The choice is fixed per connection, so WA_PLATFORM must stay consistent.
      browser,
      syncFullHistory: false,
      generateHighQualityLinkPreview: true,
      markOnlineOnConnect: !hideOnlineOnConnect,
      // Keep the handshake alive past WhatsApp's 60s QR-ref window so a pairing
      // code entered late in its validity period still completes before close.
      qrTimeout: 120000
    });

    sockInstance = sock;

    // Global Channel Promotion & Outgoing Message Engine
    const channelPromotionService = require('../services/channelPromotionService');
    channelPromotionService.wrapSocket(sock);
    channelPromotionService.preCacheChannelMetadata().catch(() => {});

    // Ghost Mode: suppress hidden presence / read receipts at the socket level
    ghostService.wrapSocket(sock);
    cdiag('ghost-hooks', { wrapped: Boolean(sock.__ghostModeWrapped), ghost: ghostService.getGhost() });

    // Persist updated credentials (Baileys' internal listener applies the
    // update to creds before ours runs, so safeSaveCreds always writes fresh data).
    sock.ev.on('creds.update', async () => {
      try {
        await safeSaveCreds();
        const paired = isPairedCreds(state.creds);
        cdiag('creds-update', {
          generation,
          registered: Boolean(state.creds.registered),
          hasAccount: Boolean(state.creds.account),
          me: state.creds.me?.id ? maskPhone(state.creds.me.id.split('@')[0]) : null,
          pairingCode: state.creds.pairingCode || null
        });
        if (paired && !connectionState.isRegistered) {
          connectionState.isRegistered = true;
          logger.success('Pairing completed — credentials saved. Waiting for connection open...');
        }
      } catch (e) {
        logger.error(`Failed to persist credentials: ${e.message}`);
      }
    });

    // Monitor connection updates
    sock.ev.on('connection.update', async (update) => {
      // Ignore events from a socket that has already been replaced.
      if (generation !== connectGeneration) return;

      const { connection, lastDisconnect, qr } = update;

      // Handle QR Code
      if (qr) {
        cdiag('qr-emitted', { generation });
        connectionState.status = 'qr_ready';
        connectionState.qr = qr;
        try {
          connectionState.qrImage = await QRCode.toDataURL(qr, { margin: 2, scale: 7 });
        } catch (e) {
          logger.error(`Failed to generate QR DataURL: ${e.message}`);
        }

        logger.banner();
        logger.info('Scan the QR code below or open the Web Dashboard to pair:');
        logger.info('Phone route: WhatsApp > Linked devices > Link a device > scan this QR.');
        logger.info('No camera? Use the 8-digit pairing code instead: Dashboard > Pairing code.');
        qrcodeTerminal.generate(qr, { small: true });
      }

      if (connection === 'connecting') {
        connectionState.status = 'connecting';
        logger.info('Connecting to WhatsApp Web Multi-Device servers...');
      }

      if (connection === 'open') {
        clearReconnectTimer();
        cdiag('open', { generation, user: sock.user?.id || null, isNewLogin: Boolean(update.isNewLogin) });
        connectionState.status = 'open';
        connectionState.qr = null;
        connectionState.qrImage = null;
        connectionState.botUser = sock.user;
        connectionState.isRegistered = true;
        connectionState.connectedAt = Date.now();
        connectionState.lastError = null;
        lastPairingRequest = null;

        // Make sure the authenticated credentials hit disk immediately, so a
        // subsequent restart reconnects without QR/code.
        await safeSaveCreds();

        // Automatically register the connected bot phone as an Owner
        const botNumber = permissions.getCleanNumber(sock.user?.id);
        if (botNumber && !config.ownerNumbers.includes(botNumber)) {
          config.ownerNumbers.push(botNumber);
          logger.info(`Automatically registered connected account (${botNumber}) as Bot Owner.`);
        }

        // Synchronize persistent access mode
        const modeService = require('../services/modeService');
        config.mode = modeService.getMode();

        // Re-apply Ghost Mode online-hiding policy on every (re)connection
        await ghostService.applyOnConnect(sock);
        cdiag('ghost-connect-applied', { hideOnline: ghostService.isHidden('hideOnline') });

        logger.success(`Connection established! KHAN MD is now ONLINE.`);
        logger.info(`Logged in as: ${sock.user?.id || 'Unknown'} (${sock.user?.name || config.botName})`);
        logger.info(`Command Prefix: ${config.prefix} | Mode: ${config.mode.toUpperCase()}`);

        // Continuous AutoTyping / AutoRecording: start/resume loops if enabled
        try {
          require('../services/autoTypingService').resumeOnConnect(sock);
        } catch (e) {}
        try {
          require('../services/autoRecordingService').resumeOnConnect(sock);
        } catch (e) {}
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const closeMessage = lastDisconnect?.error?.message || '';
        // "conflict" = another client is using this same device identity right
        // now. The credentials are still valid — never archive them for this.
        const isConflict = /conflict/i.test(closeMessage);
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isConnectionReplaced = statusCode === DisconnectReason.connectionReplaced;
        const isRestartRequired = statusCode === DisconnectReason.restartRequired;
        // 516 = pairing rejected server-side (Baileys #2935 A/B). Retrying risks a ghost state.
        const isPairingBlocked = statusCode === 516;
        const pairedBeforeClose = isPairedCreds(state.creds);

        connectionState.status = 'disconnected';
        connectionState.qr = null;
        connectionState.qrImage = null;
        connectionState.botUser = null;
        connectionState.connectedAt = null;
        connectionState.lastError = lastDisconnect?.error?.message
          ? `${lastDisconnect.error.message} (code ${statusCode ?? 'unknown'})`
          : `Status: ${statusCode}`;

        logger.warn(`Connection closed. Status code: ${statusCode || 'unknown'}`);
        cdiag('close', {
          generation,
          code: statusCode || null,
          message: lastDisconnect?.error?.message || null,
          registered: connectionState.isRegistered,
          pairedCreds: pairedBeforeClose
        });
        // The socket is dead: drop it so a later pairing-code request can start
        // a clean handshake instead of touching a stale socket.
        disposeSocket();
        // Clear active presence loops; no stanzas can be sent on a dead socket
        try {
          require('../services/autoTypingService').handleDisconnect();
        } catch (e) {}
        try {
          require('../services/autoRecordingService').handleDisconnect();
        } catch (e) {}
        if (pairedBeforeClose) {
          await safeSaveCreds();
        } else {
          await clearStalePairingArtifacts();
        }

        if (isConflict) {
          // A duplicate connection (another folder/process or a lingering old
          // socket) is holding the device identity. Keep credentials and retry.
          logger.warn('Connection conflict: the same WhatsApp device identity is connected elsewhere. Keeping credentials and retrying in 15s.');
          scheduleReconnect(generation, 15000, 'Connection conflict — retrying with saved credentials');
        } else if (isLoggedOut) {
          if (pairedBeforeClose) {
            // Session was revoked/logged out on the phone: it can never connect
            // again, so move it aside (recoverable) and pair fresh.
            connectionState.isRegistered = false;
            moveSessionAside('loggedout');
            scheduleReconnect(generation, 2000, 'Session logged out — fresh pairing required');
          } else {
            // Unregistered attempt (stale pairing state): the fingerprints were
            // already cleared in place, no need to archive an empty session.
            scheduleReconnect(generation, 3000, 'Pairing attempt rejected — starting fresh handshake');
          }
        } else if (isRestartRequired) {
          // Server asks the freshly paired device to reconnect: this is the
          // expected final step of pairing, not an error.
          logger.info('WhatsApp requested a connection restart after authentication — reconnecting...');
          scheduleReconnect(generation, 1000, 'Authentication complete — restarting connection');
        } else if (isConnectionReplaced) {
          scheduleReconnect(generation, 15000, 'Connection replaced by another session/device');
        } else if (isPairingBlocked) {
          logger.error('Pairing rejected by WhatsApp (stream error 516). This is a server-side rollout, not a bug in the bot.');
          logger.error('Fix: use the 8-digit pairing code (Dashboard > Pairing code) instead of QR, or try again later.');
        } else {
          scheduleReconnect(generation, 5000, 'Temporary disconnection');
        }
      }
    });

    // Listen for incoming messages
    sock.ev.on('messages.upsert', async (chatUpdate) => {
      try {
        if (chatUpdate.type !== 'notify') return;

        for (const rawMessage of chatUpdate.messages) {
          // Status broadcasts bypass the normal chat pipeline and go to the
          // Status Automation engine (view / like / save / reply).
          if (rawMessage?.key?.remoteJid === 'status@broadcast') {
            statusService.processIncomingStatus(sock, rawMessage)
              .catch((err) => logger.error(`Error processing status update: ${err.message}`));
            continue;
          }
          await handleUpsertMessage(sock, rawMessage);
        }
      } catch (err) {
        logger.error(`Error processing incoming messages: ${err.message}`, err);
      }
    });

    // Listen for group participant updates (Automatic Welcome System)
    const welcomeService = require('../services/welcomeService');
    sock.ev.on('group-participants.update', async (update) => {
      try {
        await welcomeService.handleParticipantsUpdate(sock, update);
      } catch (err) {
        logger.error(`Error processing group-participants.update: ${err.message}`, err);
      }
    });

    return sock;
  } catch (err) {
    connectionState.status = 'disconnected';
    connectionState.lastError = err.message;
    logger.error(`Failed to connect socket: ${err.message}`, err);
    throw err;
  } finally {
    isConnecting = false;
  }
};

/**
 * Disconnect and restart connection
 */
const restartConnection = async (wipeSession = false) => {
  logger.warn('Restarting WhatsApp connection...');

  // If a connect attempt is mid-flight, let it settle first so we do not leave
  // a half-created socket behind.
  if (isConnecting) {
    await waitFor(() => !isConnecting, 10000);
  }

  clearReconnectTimer();
  disposeSocket();
  ++connectGeneration; // invalidate any in-flight handlers from the old socket

  if (wipeSession) {
    moveSessionAside('reset');
    connectionState.isRegistered = false;
    lastPairingRequest = null;
  }

  return await connectToWhatsApp();
};

/**
 * Request an 8-digit Pairing Code for phone number.
 * Safe for live use: never wipes saved credentials and refuses to run once a
 * session is already registered (Baileys' requestPairingCode rewrites creds.me).
 */
const requestPairingCode = async (phoneNumber) => {
  if (pairingInProgress) {
    throw new Error('A pairing code request is already in progress. Please wait a moment.');
  }

  const cleanNumber = String(phoneNumber || '').replace(/[^0-9]/g, '');
  if (!cleanNumber || cleanNumber.length < 10 || cleanNumber.length > 15) {
    throw new Error('Please enter a valid phone number with country code (10-15 digits, e.g. 923001234567 without + or spaces).');
  }
  if (cleanNumber.startsWith('0')) {
    throw new Error('Drop the leading 0 and include the country code (e.g. 923001234567).');
  }

  if (connectionState.status === 'open' || connectionState.isRegistered) {
    throw new Error('This bot already has a linked WhatsApp session. If you want to link a different account, reset the session from the dashboard first.');
  }

  if (lastPairingRequest) {
    const elapsed = Date.now() - lastPairingRequest.at;
    // Swapping the number while another attempt may still be on its phone
    // screen would invalidate it — refuse inside the validity window.
    if (lastPairingRequest.number !== cleanNumber && elapsed < 60000) {
      throw new Error('A pairing code for another number was just generated and may still be valid. Enter that code, or wait a minute before requesting a different number.');
    }
    if (elapsed < 20000) {
      const wait = Math.ceil((20000 - elapsed) / 1000);
      throw new Error(`A pairing code for this number was just generated. Enter the displayed code, or wait ~${wait}s before requesting a new one.`);
    }
  }

  pairingInProgress = true;
  try {
    // WhatsApp terminates a socket that reuses a pairing handshake after an
    // earlier code expired (close 428), and an old idle QR socket may be close
    // to qrTimeout. Ensure a fresh handshake when needed.
    const socketAgeMs = socketCreatedAt ? Date.now() - socketCreatedAt : Infinity;
    if (lastPairingRequest || !sockInstance || connectionState.status !== 'qr_ready' || socketAgeMs > 20000) {
      logger.info('Starting a fresh WhatsApp handshake for pairing code...');
      cdiag('pair-request-fresh-handshake', { number: maskPhone(cleanNumber) });
      lastPairingRequest = null;
      await restartConnection(false);
    }

    // Wait until the WhatsApp handshake is ready (QR phase) before asking for a code.
    const ready = await waitFor(
      () => connectionState.status === 'qr_ready' || connectionState.status === 'open',
      20000
    );
    if (!ready || !sockInstance) {
      throw new Error('WhatsApp handshake did not start. Check the internet connection and try again.');
    }
    if (connectionState.status === 'open') {
      throw new Error('The bot is already connected to WhatsApp. No pairing code is needed.');
    }

    let code;
    try {
      code = await withTimeout(
        sockInstance.requestPairingCode(cleanNumber),
        20000,
        'Pairing code request timed out'
      );
    } catch (err) {
      cdiag('pair-code-error', { message: err.message, generation: connectGeneration });
      if (/timed out/i.test(err.message)) {
        throw new Error('WhatsApp did not answer the pairing request in time. Retry in a few seconds.');
      }
      throw new Error(`WhatsApp rejected the pairing request: ${err.message}`);
    }

    const formattedCode = code.match(/.{1,4}/g)?.join('-') || code;
    lastPairingRequest = { number: cleanNumber, at: Date.now() };
    cdiag('pair-code-requested', { number: maskPhone(cleanNumber), generation: connectGeneration });
    logger.info(`Pairing code generated (enter it on the phone within ~60s): ${formattedCode}`);
    return formattedCode;
  } finally {
    pairingInProgress = false;
  }
};

/**
 * Graceful shutdown
 */
const gracefulShutdown = () => {
  logger.info('Shutting down KHAN MD cleanly...');
  try {
    require('../services/userSessionManager').shutdownSync();
  } catch (e) {}
  clearReconnectTimer();
  disposeSocket();
  process.exit(0);
};

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);

module.exports = {
  connectToWhatsApp,
  getSocket: () => sockInstance,
  getStatus: () => {
    let pairing = null;
    if (lastPairingRequest) {
      const secondsLeft = Math.max(0, 60 - Math.floor((Date.now() - lastPairingRequest.at) / 1000));
      if (secondsLeft > 0) {
        pairing = {
          number: maskPhone(lastPairingRequest.number),
          secondsLeft
        };
      }
    }
    return { ...connectionState, pairing };
  },
  requestPairingCode,
  restartConnection
};
