/**
 * Offline verification for .pair / .dispair.
 * No real WhatsApp handshake is performed here — that requires the owner's
 * phone and is reported separately as a manual test.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const config = require('../src/config/config');
const db = require('../src/database/db');
const pluginLoader = require('../src/core/pluginLoader');
const menuGenerator = require('../src/menus/menuGenerator');
const sessionManager = require('../src/services/userSessionManager');
const pairFlow = require('../src/services/pairFlow');
const { normalizePhone, formatPairingCode, maskNumber } = require('../src/helpers/pairingUtils');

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

const createdIds = [];
const track = (id) => createdIds.push(id);

const makeAuthDir = (id) => {
  const dir = sessionManager.authDirFor(id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

const makeFakeSession = ({ id, ownerNumber, phoneNumber, status = 'pairing', withDir = true, withRecord = true }) => {
  const authDir = makeAuthDir(id);
  if (withRecord) {
    db.savePairSession(id, {
      id,
      ownerJid: `${ownerNumber}@s.whatsapp.net`,
      ownerNumber,
      phoneNumber,
      status,
      createdAt: Date.now()
    });
  }
  const session = {
    id,
    authDir,
    ownerJid: `${ownerNumber}@s.whatsapp.net`,
    ownerNumber,
    phoneNumber,
    pairPhone: phoneNumber,
    notifyJid: null,
    notifyQuoted: null,
    status,
    pendingPair: status === 'pairing',
    codeRequested: false,
    registered: false,
    pairedAt: null,
    reconnectAttempt: 0,
    reconnectTimer: null,
    pairTimer: null,
    cleanedUp: false,
    sock: null,
    state: null,
    saveQueue: Promise.resolve(),
    generation: 0,
    connecting: false
  };
  sessionManager.sessions.set(id, session);
  sessionManager.byOwner.set(ownerNumber, id);
  sessionManager.byPhone.set(phoneNumber, id);
  track(id);
  return session;
};

(async () => {
  console.log('=== KHAN MD — PAIRING SYSTEM OFFLINE TESTS ===\n');
  await pluginLoader.loadAll();

  await test('commands registered in MAIN category', async () => {
    const pair = pluginLoader.getCommand('pair');
    const dispair = pluginLoader.getCommand('dispair');
    assert(pair, '.pair missing');
    assert(dispair, '.dispair missing');
    assert.strictEqual(pair.category, 'main');
    assert.strictEqual(dispair.category, 'main');
    assert.strictEqual(pluginLoader.getCommand('paircode').name, 'pair');
    assert.strictEqual(pluginLoader.getCommand('linkwa').name, 'pair');
    assert.strictEqual(pluginLoader.getCommand('unpair').name, 'dispair');
  });

  await test('main menu card lists .pair and .dispair', async () => {
    const card = menuGenerator.generateCategoryMenu('main', pluginLoader);
    assert(card.includes('.pair'), '.pair not in main menu card');
    assert(card.includes('.dispair'), '.dispair not in main menu card');
  });

  await test('phone number validation', async () => {
    assert.strictEqual(normalizePhone('923001234567').number, '923001234567');
    assert.strictEqual(normalizePhone('+92 300 1234567').number, '923001234567');
    assert.strictEqual(normalizePhone('00923001234567').number, '923001234567');
    assert.strictEqual(normalizePhone('03001234567').ok, false, 'leading 0 must be rejected');
    assert.strictEqual(normalizePhone('abc').ok, false);
    assert.strictEqual(normalizePhone('123').ok, false);
    assert.strictEqual(normalizePhone('1234567890123456').ok, false);
    assert.strictEqual(formatPairingCode('ABCD1234'), 'ABCD-1234');
    assert.strictEqual(maskNumber('923001234567').includes('1234567'), false, 'mask must hide middle digits');
  });

  await test('duplicate owner session is rejected', async () => {
    const s = makeFakeSession({ id: 'test-dup-owner', ownerNumber: '990000000101', phoneNumber: '990000000101', status: 'open' });
    assert.throws(
      () => sessionManager.preflight({ ownerNumber: '990000000101', phoneNumber: '990000000102' }),
      /already have a linked session/i
    );
    sessionManager._purgeSession(s);
  });

  await test('duplicate phone session is rejected', async () => {
    const s = makeFakeSession({ id: 'test-dup-phone', ownerNumber: '990000000103', phoneNumber: '990000000104', status: 'open' });
    assert.throws(
      () => sessionManager.preflight({ ownerNumber: '990000000105', phoneNumber: '990000000104' }),
      /already linked/i
    );
    sessionManager._purgeSession(s);
  });

  await test('pairing rate limit is enforced', async () => {
    const owner = '990000000106';
    db.setPairAttemptAt(owner, Date.now());
    assert.throws(
      () => sessionManager.preflight({ ownerNumber: owner }),
      /wait .*s before/i
    );
    delete db.data.pairAttempts[owner];
    db.saveNow();
  });

  await test('primary bot number cannot be paired or unpaired', async () => {
    const original = sessionManager._primaryNumber;
    sessionManager._primaryNumber = () => '923447363056';
    try {
      assert.throws(
        () => sessionManager.preflight({ ownerNumber: '990000000107', phoneNumber: '923447363056' }),
        /main bot account/i
      );
      const s = makeFakeSession({ id: 'test-primary-protect', ownerNumber: '923447363056', phoneNumber: '923447363056', status: 'open' });
      await assert.rejects(
        () => sessionManager.dispair({ requesterNumber: '923447363056' }),
        /cannot be disconnected/i
      );
      // Restore the primary and clean the test record directly.
      sessionManager._primaryNumber = original;
      sessionManager._purgeSession(s);
    } finally {
      sessionManager._primaryNumber = original;
    }
  });

  await test('pairing isolation: dispair only removes the requester session', async () => {
    const a = makeFakeSession({ id: 'test-isolation-a', ownerNumber: '990000000108', phoneNumber: '990000000108', status: 'open' });
    const b = makeFakeSession({ id: 'test-isolation-b', ownerNumber: '990000000109', phoneNumber: '990000000109', status: 'open' });

    const result = await sessionManager.dispair({ requesterNumber: '990000000108' });
    assert.strictEqual(result.phoneNumber, '990000000108');
    assert.strictEqual(sessionManager.sessions.has(a.id), false, 'requester session still present');
    assert.strictEqual(sessionManager.sessions.has(b.id), true, 'other user session was touched');
    assert.strictEqual(db.getPairSession(a.id), null);
    assert(db.getPairSession(b.id), 'other user metadata was removed');

    sessionManager._purgeSession(b);
  });

  await test('unauthorized dispair is rejected', async () => {
    await assert.rejects(
      () => sessionManager.dispair({ requesterNumber: '990000000110' }),
      /No linked WhatsApp session/i
    );
  });

  await test('pairing timeout cleanup removes credentials and metadata', async () => {
    const s = makeFakeSession({ id: 'test-timeout', ownerNumber: '990000000111', phoneNumber: '990000000111', status: 'pairing' });
    assert(fs.existsSync(s.authDir), 'test auth dir missing');
    await sessionManager._failPairing(s, 'Pairing timed out (test)');
    assert.strictEqual(fs.existsSync(s.authDir), false, 'auth dir not removed');
    assert.strictEqual(db.getPairSession(s.id), null, 'metadata not removed');
    assert.strictEqual(sessionManager.sessions.has(s.id), false, 'session still registered');
  });

  await test('duplicate pairing attempts are capped', async () => {
    const fakes = [];
    for (let i = 0; i < 3; i++) {
      const fake = makeFakeSession({
        id: `test-cap-${i}`,
        ownerNumber: `99000000012${i}`,
        phoneNumber: `99000000012${i}`,
        status: 'code_sent'
      });
      fake.pendingPair = true;
      fakes.push(fake);
    }
    assert.throws(
      () => sessionManager.preflight({ ownerNumber: '990000000130', phoneNumber: '990000000130' }),
      /Too many pairing attempts/i
    );
    fakes.forEach((s) => sessionManager._purgeSession(s));
  });

  await test('pair/dispair bypass private mode but stay private-chat only', async () => {
    const modeService = require('../src/services/modeService');
    const previousMode = db.getSettings().mode;
    modeService.setMode('private');
    try {
      const base = {
        rawMessage: { key: { remoteJid: '990000000150@s.whatsapp.net', fromMe: false } },
        sock: null,
        senderJid: '990000000150@s.whatsapp.net'
      };
      const pair = pluginLoader.getCommand('pair');
      const dispair = pluginLoader.getCommand('dispair');
      assert.strictEqual(modeService.validateAccess({ ...base, commandName: 'pair', plugin: pair }).allowed, true);
      assert.strictEqual(modeService.validateAccess({ ...base, commandName: 'dispair', plugin: dispair }).allowed, true);

      // Aliases resolve to the same plugins and must keep the same exception
      const pairAlias = pluginLoader.getCommand('paircode');
      const dispairAlias = pluginLoader.getCommand('unpair');
      assert.strictEqual(modeService.validateAccess({ ...base, commandName: 'paircode', plugin: pairAlias }).allowed, true);
      assert.strictEqual(modeService.validateAccess({ ...base, commandName: 'unpair', plugin: dispairAlias }).allowed, true);

      // Owner-only commands stay blocked for non-paired users
      const ownerOnly = modeService.validateAccess({ ...base, commandName: 'groupid', plugin: pluginLoader.getCommand('groupid') });
      assert.strictEqual(ownerOnly.allowed, false);

      const group = modeService.validateAccess({ ...base, commandName: 'pair', plugin: pair, isGroupChat: true });
      assert.strictEqual(group.allowed, false);
      assert.strictEqual(group.reason, 'private_only');

      const other = modeService.validateAccess({ ...base, commandName: 'menu', plugin: pluginLoader.getCommand('menu') });
      assert.strictEqual(other.allowed, false);
      assert.strictEqual(other.silent, true);
    } finally {
      modeService.setMode(previousMode || 'public');
    }
  });

  await test('pairing code delivery path (mock socket)', async () => {
    const s = makeFakeSession({ id: 'test-code-delivery', ownerNumber: '990000000140', phoneNumber: '990000000140', status: 'pairing' });
    s.pendingPair = true;
    s.sock = { requestPairingCode: async () => 'ABCD1234' };
    let sent = null;
    const originalNotice = sessionManager._sendNotice;
    sessionManager._sendNotice = async (session, text) => { sent = text; };
    try {
      await sessionManager._requestCode(s);
      assert(sent && sent.includes('ABCD-1234'), 'pairing code was not formatted/delivered');
      assert.strictEqual(db.getPairSession(s.id).status, 'code_sent');
    } finally {
      sessionManager._sendNotice = originalNotice;
      sessionManager._purgeSession(s);
    }
  });

  await test('pairing code rejection cleans the session', async () => {
    const s = makeFakeSession({ id: 'test-code-reject', ownerNumber: '990000000141', phoneNumber: '990000000141', status: 'pairing' });
    s.pendingPair = true;
    s.sock = { requestPairingCode: async () => { throw new Error('rejected-test'); } };
    const originalNotice = sessionManager._sendNotice;
    sessionManager._sendNotice = async () => {};
    try {
      await sessionManager._requestCode(s);
      assert.strictEqual(sessionManager.sessions.has(s.id), false, 'session not cleaned');
      assert.strictEqual(fs.existsSync(s.authDir), false, 'auth dir not cleaned');
      assert.strictEqual(db.getPairSession(s.id), null, 'metadata not cleaned');
    } finally {
      sessionManager._sendNotice = originalNotice;
    }
  });

  await test('restart recovery classifies paired vs dead sessions', async () => {
    const good = makeFakeSession({ id: 'test-resume-good', ownerNumber: '990000000142', phoneNumber: '990000000142', status: 'open' });
    fs.writeFileSync(path.join(good.authDir, 'creds.json'), JSON.stringify({ registered: true, me: { id: '990000000142@s.whatsapp.net' } }));
    const dead = makeFakeSession({ id: 'test-resume-dead', ownerNumber: '990000000143', phoneNumber: '990000000143', status: 'pairing' });

    // Remove live map entries so startAll performs real restoration.
    sessionManager.byOwner.delete(good.ownerNumber);
    sessionManager.byPhone.delete(good.phoneNumber);
    sessionManager.sessions.delete(good.id);
    sessionManager.byOwner.delete(dead.ownerNumber);
    sessionManager.byPhone.delete(dead.phoneNumber);
    sessionManager.sessions.delete(dead.id);

    sessionManager.shuttingDown = true;
    sessionManager.started = false;
    try {
      await sessionManager.startAll();
      const resumed = sessionManager.sessions.get(good.id);
      assert(resumed, 'paired session was not resumed');
      assert.strictEqual(db.getPairSession(dead.id), null, 'dead pairing record was not cleaned');
      assert.strictEqual(fs.existsSync(dead.authDir), false, 'dead pairing dir was not cleaned');
      sessionManager._purgeSession(resumed);
    } finally {
      sessionManager.queue = [];
      sessionManager.activeConnects = 0;
      sessionManager.started = false;
      sessionManager.shuttingDown = false;
    }
  });

  await test('interactive .pair prompt routes the next number to pairing', async () => {
    const owner = '990000000160';
    const from = `${owner}@s.whatsapp.net`;
    const replies = [];
    const originalBegin = sessionManager.beginPairing;
    let captured = null;
    sessionManager.beginPairing = async (args) => {
      captured = args;
      return { id: 'mock', phoneNumber: args.phoneNumber, masked: maskNumber(args.phoneNumber) };
    };
    try {
      await pairFlow.start({
        from,
        senderNumber: owner,
        reply: async (text) => replies.push(String(text))
      });
      assert(replies[0].includes('country code'), 'prompt did not ask for a number');
      assert.strictEqual(pairFlow.hasPending(from, owner), true);

      const handled = await pairFlow.handlePendingMessage({
        sock: { sendMessage: async (jid, payload) => { replies.push(payload.text); } },
        rawMessage: { key: { remoteJid: from } },
        messageInfo: { from, senderNumber: owner, body: '923001234567' }
      });
      assert.strictEqual(handled, true);
      assert(captured && captured.phoneNumber === '923001234567');
      assert.strictEqual(pairFlow.hasPending(from, owner), false);
      assert(replies.some((r) => r.includes('PAIRING STARTED')), 'no pairing-started acknowledgement');

      const groupResult = await pairFlow.start({
        from: '120363430389145288@g.us',
        senderNumber: owner,
        reply: async (text) => replies.push(String(text))
      });
      assert.strictEqual(groupResult, false, 'group pairing prompt must be rejected');
    } finally {
      sessionManager.beginPairing = originalBegin;
      pairFlow.clearAll();
      db.data.pairAttempts && delete db.data.pairAttempts[owner];
      db.saveNow();
    }
  });

  await test('pair prompt is scoped to the requesting chat and sender', async () => {
    pairFlow.setPending('111@s.whatsapp.net', '111');
    assert.strictEqual(pairFlow.hasPending('111@s.whatsapp.net', '111'), true);
    assert.strictEqual(pairFlow.hasPending('222@s.whatsapp.net', '111'), false);
    assert.strictEqual(pairFlow.hasPending('111@s.whatsapp.net', '222'), false);
    pairFlow.clearPending('111@s.whatsapp.net', '111');
    assert.strictEqual(pairFlow.hasPending('111@s.whatsapp.net', '111'), false);
  });

  await test('session capacity guard', async () => {
    const originalMax = config.maxUserSessions;
    config.maxUserSessions = 0;
    try {
      assert.throws(
        () => sessionManager.preflight({ ownerNumber: '990000000131', phoneNumber: '990000000131' }),
        /capacity/i
      );
    } finally {
      config.maxUserSessions = originalMax;
    }
  });

  // Cleanup any remaining test artifacts.
  for (const id of createdIds) {
    const live = sessionManager.sessions.get(id);
    if (live) sessionManager._purgeSession(live);
    db.deletePairSession(id);
    try {
      fs.rmSync(sessionManager.authDirFor(id), { recursive: true, force: true });
    } catch (e) {}
  }
  db.saveNow();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('Failures:');
    failed.forEach((f) => console.log(` - ${f.name}: ${f.error}`));
    process.exitCode = 1;
  }
})();
