/**
 * Comprehensive verification for:
 * - Public multi-user web pairing & session ownership tokens
 * - Admin API authentication & remote lockout
 * - Rate limiting on web pairing
 * - Multi-user mode/owner/LID isolation
 * - Atomic database writes
 */

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const config = require('../src/config/config');
const db = require('../src/database/db');
const pluginLoader = require('../src/core/pluginLoader');
const permissions = require('../src/core/permissions');
const modeService = require('../src/services/modeService');
const sessionManager = require('../src/services/userSessionManager');
const { handleUpsertMessage } = require('../src/core/messageHandler');
const { app } = require('../src/web/server');

const results = [];
const test = async (name, fn) => {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(`FAIL  ${name} — ${err.message}`);
  }
};

const requestJson = (server, method, urlPath, { headers = {}, body = null } = {}) =>
  new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request(
      { hostname: '127.0.0.1', port: addr.port, path: urlPath, method, headers: reqHeaders },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch (e) {}
          resolve({ status: res.statusCode, headers: res.headers, raw, json });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });

(async () => {
  console.log('=== KHAN MD — MULTI-USER WEB & SECURITY TESTS ===\n');
  const origMode = modeService.getMode();
  const origAdminToken = config.adminApiToken;
  const origConnectSession = sessionManager.connectSession.bind(sessionManager);

  pluginLoader.loadAll();

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const createdSessionIds = [];
  const tempDirs = [];

  try {
    await test('GET / serves multi-user pairing portal HTML', async () => {
      const res = await requestJson(server, 'GET', '/');
      assert.strictEqual(res.status, 200);
      assert(res.raw.includes('Multi-User WhatsApp Bot Platform'));
      assert(res.raw.includes('/api/sessions/pair'));
    });

    await test('GET /api/health and /api/public/info work independently of primary bot', async () => {
      const h = await requestJson(server, 'GET', '/api/health');
      assert.strictEqual(h.status, 200);
      assert.strictEqual(h.json.ok, true);
      assert(typeof h.json.memoryMB === 'number');

      const info = await requestJson(server, 'GET', '/api/public/info');
      assert.strictEqual(info.status, 200);
      assert.strictEqual(info.json.publicPairingEnabled, true);
      assert(info.json.totalCommands >= 100);
    });

    await test('Remote unauthenticated access to admin endpoints is blocked (403/401)', async () => {
      config.adminApiToken = '';
      const r1 = await requestJson(server, 'POST', '/api/restart', {
        headers: { 'x-forwarded-for': '203.0.113.99' },
        body: { wipeSession: true }
      });
      assert.strictEqual(r1.status, 403);

      const r2 = await requestJson(server, 'POST', '/api/settings/mode', {
        headers: { 'x-forwarded-for': '203.0.113.99' },
        body: { mode: 'private' }
      });
      assert.strictEqual(r2.status, 403);

      config.adminApiToken = 'test-secret-admin-token-123456';
      const r3 = await requestJson(server, 'POST', '/api/reload', {
        headers: { 'x-forwarded-for': '203.0.113.99' }
      });
      assert.strictEqual(r3.status, 401);

      const r4 = await requestJson(server, 'POST', '/api/reload', {
        headers: { 'x-forwarded-for': '203.0.113.99', 'x-admin-token': 'test-secret-admin-token-123456' }
      });
      assert.strictEqual(r4.status, 200);
      assert.strictEqual(r4.json.success, true);
    });

    await test('Public /api/status does not leak qrImage or botUser to remote clients', async () => {
      config.adminApiToken = 'test-secret-admin-token-123456';
      const res = await requestJson(server, 'GET', '/api/status', {
        headers: { 'x-forwarded-for': '203.0.113.99' }
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.json.qrImage, null);
      assert.strictEqual(res.json.botUser, null);
    });

    await test('Web pairing issues 8-digit code, hashes token, and enforces session ownership', async () => {
      // Mock connectSession so no live WhatsApp socket is opened
      sessionManager.connectSession = async (session) => {
        session.sock = {
          user: { id: `${session.pairPhone}:1@s.whatsapp.net` },
          ev: { removeAllListeners: () => {} },
          end: () => {},
          logout: async () => {},
          requestPairingCode: async () => 'ABCD1234'
        };
        await sessionManager._requestCode(session);
      };

      const testPhone = `92300${Math.floor(1000000 + Math.random() * 8999999)}`;
      const pairRes = await requestJson(server, 'POST', '/api/sessions/pair', {
        headers: { 'x-forwarded-for': '198.51.100.10' },
        body: { phoneNumber: testPhone }
      });
      assert.strictEqual(pairRes.status, 200);
      assert.strictEqual(pairRes.json.success, true);
      assert.strictEqual(pairRes.json.code, 'ABCD-1234');
      assert(pairRes.json.sessionId);
      assert(pairRes.json.sessionToken);
      createdSessionIds.push(pairRes.json.sessionId);

      // Verify token is hashed in DB (never stored in plaintext)
      const rec = db.getPairSession(pairRes.json.sessionId);
      assert(rec && rec.webTokenHash);
      assert.notStrictEqual(rec.webTokenHash, pairRes.json.sessionToken);
      const expectedHash = crypto.createHash('sha256').update(pairRes.json.sessionToken).digest('hex');
      assert.strictEqual(rec.webTokenHash, expectedHash);

      // Unauthorized status check (wrong token) must fail with 401
      const badStatus = await requestJson(server, 'GET', `/api/sessions/${pairRes.json.sessionId}/status`, {
        headers: { 'x-session-token': 'wrong-token' }
      });
      assert.strictEqual(badStatus.status, 401);

      // Valid status check succeeds
      const goodStatus = await requestJson(server, 'GET', `/api/sessions/${pairRes.json.sessionId}/status`, {
        headers: { 'x-session-token': pairRes.json.sessionToken }
      });
      assert.strictEqual(goodStatus.status, 200);
      assert(goodStatus.json.session.maskedPhone.startsWith('+9230'));

      // Unauthorized dispair must fail with 401
      const badDispair = await requestJson(server, 'POST', `/api/sessions/${pairRes.json.sessionId}/dispair`, {
        headers: { 'x-session-token': 'wrong-token' }
      });
      assert.strictEqual(badDispair.status, 401);

      // Valid dispair succeeds and cleans up
      const goodDispair = await requestJson(server, 'POST', `/api/sessions/${pairRes.json.sessionId}/dispair`, {
        headers: { 'x-session-token': pairRes.json.sessionToken }
      });
      assert.strictEqual(goodDispair.status, 200);
      assert.strictEqual(db.getPairSession(pairRes.json.sessionId), null);
    });

    await test('Web pairing enforces per-IP rate limiting (429)', async () => {
      const testIp = '198.51.100.77';
      let got429 = false;
      for (let i = 0; i < (config.webPairRateLimitPerIp || 10) + 2; i++) {
        const res = await requestJson(server, 'POST', '/api/sessions/pair', {
          headers: { 'x-forwarded-for': testIp },
          body: { phoneNumber: 'invalid' }
        });
        if (res.status === 429) {
          got429 = true;
          break;
        }
      }
      assert.strictEqual(got429, true, 'Expected 429 rate limit response');
    });

    await test('Multi-user isolation: per-session mode & owner isolation', async () => {
      modeService.setMode('public');
      const sessA = 'test-iso-a';
      const sessB = 'test-iso-b';
      createdSessionIds.push(sessA, sessB);

      const sentA = [];
      const sockA = {
        user: { id: '923111111111@s.whatsapp.net' },
        sendMessage: async (jid, payload) => {
          sentA.push({ jid, payload });
          return { key: { id: 'm1' } };
        }
      };
      const sentB = [];
      const sockB = {
        user: { id: '923222222222@s.whatsapp.net' },
        sendMessage: async (jid, payload) => {
          sentB.push({ jid, payload });
          return { key: { id: 'm2' } };
        }
      };

      // Session A owner switches their own session to private via .mode private
      await handleUpsertMessage(
        sockA,
        { key: { remoteJid: '923111111111@s.whatsapp.net', fromMe: true, id: 'A1' }, message: { conversation: '.mode private' } },
        { scoped: true, sessionId: sessA }
      );
      assert.strictEqual(modeService.getMode(sessA), 'private');
      assert.strictEqual(modeService.getMode(sessB), 'public');
      assert.strictEqual(modeService.getMode(), 'public');

      // Platform owner number must NOT have owner access on Session A when in private mode
      const platformOwner = `${config.ownerNumbers[0]}@s.whatsapp.net`;
      await handleUpsertMessage(
        sockA,
        { key: { remoteJid: platformOwner, fromMe: false, id: 'A2' }, message: { conversation: '.ping' } },
        { scoped: true, sessionId: sessA }
      );
      assert.strictEqual(sentA.filter((m) => m.jid === platformOwner).length, 0);

      // Unauthorized user cannot toggle .mode private on Session B
      await handleUpsertMessage(
        sockB,
        { key: { remoteJid: '923999999999@s.whatsapp.net', fromMe: false, id: 'B1' }, message: { conversation: '.mode private' } },
        { scoped: true, sessionId: sessB }
      );
      assert.strictEqual(modeService.getMode(sessB), 'public');
    });

    await test('Session-scoped LID resolution reads custom authDir', async () => {
      const tmpAuth = path.join(process.cwd(), 'temp', `test-lid-${Date.now()}`);
      tempDirs.push(tmpAuth);
      fs.mkdirSync(tmpAuth, { recursive: true });
      fs.writeFileSync(path.join(tmpAuth, 'lid-mapping-555111.json'), JSON.stringify('923555111222'));
      const ids = permissions.resolveAllKnownIdentifiers('555111@lid', null, tmpAuth);
      assert(ids.includes('923555111222'));
    });

    await test('Database atomic saveNow writes valid JSON and backup', async () => {
      db.saveNow();
      const main = JSON.parse(fs.readFileSync(db.filePath, 'utf8'));
      const bak = JSON.parse(fs.readFileSync(db.backupPath, 'utf8'));
      assert(main.settings && bak.settings);
    });
  } finally {
    sessionManager.connectSession = origConnectSession;
    config.adminApiToken = origAdminToken;
    modeService.setMode(origMode);
    for (const id of createdSessionIds) {
      try {
        const s = sessionManager.sessions.get(id);
        if (s) sessionManager._purgeSession(s);
        else db.deletePairSession(id);
        if (db.data.sessionSettings) delete db.data.sessionSettings[id];
      } catch (e) {}
    }
    for (const d of tempDirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch (e) {}
    }
    db.saveNow();
    await new Promise((resolve) => server.close(resolve));
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
})();
