/**
 * Live (network) probe: proves the per-user pairing engine can open a real
 * Baileys handshake and reach the QR/link phase. It does NOT request a pairing
 * code for any phone number and does not touch saved bot sessions.
 */

const fs = require('fs');
const path = require('path');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const { Browsers } = require('@whiskeysockets/baileys');

const DIR = path.join(process.cwd(), 'temp', 'pair-handshake-test');

(async () => {
  fs.rmSync(DIR, { recursive: true, force: true });
  fs.mkdirSync(DIR, { recursive: true });

  const startedAt = Date.now();
  let sock;
  let outcome = 'timeout';

  try {
    const { version } = await fetchLatestBaileysVersion();
    const { state, saveCreds } = await useMultiFileAuthState(DIR);

    sock = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      auth: state,
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      qrTimeout: 120000,
      markOnlineOnConnect: false
    });

    sock.ev.on('creds.update', saveCreds);

    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 35000);
      sock.ev.on('connection.update', (update) => {
        if (update.qr) {
          outcome = 'qr';
          clearTimeout(timer);
          resolve();
        } else if (update.connection === 'open') {
          outcome = 'open';
          clearTimeout(timer);
          resolve();
        } else if (update.connection === 'close') {
          const code = update.lastDisconnect?.error?.output?.statusCode;
          outcome = `closed:${code || 'unknown'}`;
          clearTimeout(timer);
          resolve();
        }
      });
    });
  } catch (err) {
    outcome = `error:${err.message}`;
  } finally {
    try {
      if (sock) {
        sock.ev.removeAllListeners();
        sock.end(undefined);
      }
    } catch (e) {}
    fs.rmSync(DIR, { recursive: true, force: true });
  }

  const ms = Date.now() - startedAt;
  if (outcome === 'qr') {
    console.log(`PASS  live handshake reached pairing/QR phase in ${ms}ms`);
  } else {
    console.log(`FAIL  live handshake outcome=${outcome} (${ms}ms)`);
    process.exitCode = 1;
  }
})();
