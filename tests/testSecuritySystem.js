const assert = require('assert');
const path = require('path');
const fs = require('fs');
const db = require('../src/database/index');
const securityService = require('../src/services/securityService');
const pluginLoader = require('../src/core/pluginLoader');
const commandHandler = require('../src/core/commandHandler');
const { handleUpsertMessage, clearGroupMetadataCache } = require('../src/core/messageHandler');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('   RUNNING GROUP SECURITY SYSTEM TESTS   ');
console.log('              KHAN MD BOT                ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// Mock socket factory for simulating WhatsApp group interactions
const createMockSocket = (options = {}) => {
  const isBotAdmin = options.isBotAdmin !== undefined ? options.isBotAdmin : true;
  const botNumber = '923447363056';
  const botJid = `${botNumber}:6@s.whatsapp.net`;

  const sentMessages = [];
  const deletedMessages = [];
  const removedParticipants = [];

  const participants = [
    { id: botJid, admin: isBotAdmin ? 'admin' : null },
    { id: '923000000000@s.whatsapp.net', admin: 'superadmin' }, // Group Creator / Owner
    { id: '923111111111@s.whatsapp.net', admin: 'admin' },      // Group Admin
    { id: '923222222222@s.whatsapp.net', admin: null },         // Test Member 1
    { id: '923333333333@s.whatsapp.net', admin: null }          // Test Member 2
  ];

  return {
    user: { id: botJid, name: 'moazzam' },
    sentMessages,
    deletedMessages,
    removedParticipants,
    groupMetadata: async (groupJid) => ({
      id: groupJid,
      subject: 'Security Test Group',
      participants
    }),
    sendMessage: async (jid, payload, opts) => {
      sentMessages.push({ jid, payload, opts });
      if (payload && payload.delete) {
        deletedMessages.push({ jid, key: payload.delete });
      }
      return { key: { id: 'BOT_MSG_' + Math.random().toString(36).substring(7) } };
    },
    groupParticipantsUpdate: async (groupJid, participantsList, action) => {
      if (!isBotAdmin) {
        throw new Error('403 Forbidden: Bot is not an admin');
      }
      if (action === 'remove') {
        removedParticipants.push(...participantsList);
      }
      return { status: 200, participants: participantsList };
    }
  };
};

const runAsyncTest = async (testName, fn) => {
  try {
    process.stdout.write(`Testing ${testName}... `);
    await fn();
    console.log(`✅ [PASS]`);
  } catch (err) {
    console.log(`❌ [FAIL]`);
    console.error(`   Reason: ${err.message}`);
    throw err;
  }
};

(async () => {
  pluginLoader.loadAll();

  const groupJid = '120363999999999999@g.us';
  const member1Number = '923222222222';
  const member1Jid = `${member1Number}@s.whatsapp.net`;
  const adminNumber = '923111111111';
  const adminJid = `${adminNumber}@s.whatsapp.net`;
  const ownerNumber = '923000000000';
  const ownerJid = `${ownerNumber}@s.whatsapp.net`;

  // Reset test group in db
  db.updateGroup(groupJid, g => {
    g.antibadword = false;
    g.antispam = false;
    g.antilink = false;
    g.warnings = {};
    g.filterWords = [];
  });

  // TEST 1: Initial prohibited words list & variations
  await runAsyncTest('TEST 1: Badword regex matcher for initial prohibited list & variations', async () => {
    const prohibitedWords = [
      'mc', 'bc', 'tmkc', 'tmk', 'madarchod', 'gandu',
      'mkl', 'bkl', 'fuck u', 'fuck you', 'bhen chod',
      'bhenchod', 'behenchod', 'loda'
    ];

    for (const word of prohibitedWords) {
      const res = securityService.checkBadword(`Hello ${word} test`);
      assert.strictEqual(res.detected, true, `Word "${word}" must be detected`);
    }

    // Punctuation and spacing variations
    assert.strictEqual(securityService.checkBadword('b.c').detected, true, 'b.c variation must match');
    assert.strictEqual(securityService.checkBadword('b c').detected, true, 'b c variation must match');
    assert.strictEqual(securityService.checkBadword('m.c').detected, true, 'm.c variation must match');
    assert.strictEqual(securityService.checkBadword('m-c').detected, true, 'm-c variation must match');
    assert.strictEqual(securityService.checkBadword('b_c').detected, true, 'b_c variation must match');
    assert.strictEqual(securityService.checkBadword('g-a-n-d-u').detected, true, 'g-a-n-d-u variation must match');
    assert.strictEqual(securityService.checkBadword('b.h.e.n.c.h.o.d').detected, true, 'b.h.e.n.c.h.o.d variation must match');
    assert.strictEqual(securityService.checkBadword('f.u.c.k   y.o.u').detected, true, 'f.u.c.k y.o.u variation must match');
    assert.strictEqual(securityService.checkBadword('fuck   u').detected, true, 'fuck u variation must match');
  });

  // TEST 2: False positive avoidance in badwords
  await runAsyncTest('TEST 2: False positive prevention for innocent words', async () => {
    const innocentPhrases = [
      'abc',
      'McDonalds is open',
      'read the document carefully',
      'please wait loading',
      'because of the rain',
      'let us have lunch',
      'welcome everyone',
      'the clock is ticking'
    ];

    for (const phrase of innocentPhrases) {
      const res = securityService.checkBadword(phrase);
      assert.strictEqual(res.detected, false, `Innocent phrase "${phrase}" must NOT be detected as badword`);
    }
  });

  // TEST 3: Link detection & false positive prevention
  await runAsyncTest('TEST 3: Link detection and non-URL false positive avoidance', async () => {
    // Prohibited links
    assert.strictEqual(securityService.checkLink('join here chat.whatsapp.com/ABCDEF12345678901234').detected, true);
    assert.strictEqual(securityService.checkLink('https://scam-site.org/phish').detected, true);
    assert.strictEqual(securityService.checkLink('visit www.free-credits.xyz now').detected, true);
    assert.strictEqual(securityService.checkLink('check badsite[dot]com').detected, true);

    // Innocent non-URL texts
    assert.strictEqual(securityService.checkLink('The price is 1.5 dollars').detected, false);
    assert.strictEqual(securityService.checkLink('Weight is 10.5 kg').detected, false);
    assert.strictEqual(securityService.checkLink('Release v1.0.0 is out').detected, false);
    assert.strictEqual(securityService.checkLink('Wait... what happened?').detected, false);
    assert.strictEqual(securityService.checkLink('e.g. for example and etc.').detected, false);
  });

  // TEST 4: Anti Badword enforcement (Strikes 1, 2, 3 and 4th removal)
  await runAsyncTest('TEST 4: Anti-Badword end-to-end enforcement (Strikes 1..3, 4th Kick)', async () => {
    const sock = createMockSocket({ isBotAdmin: true });

    // Enable antibadword
    db.updateGroup(groupJid, g => {
      g.antibadword = true;
      delete g.warnings[member1Number];
    });

    // Strike 1
    const msg1 = {
      key: { remoteJid: groupJid, id: 'MSG_BAD_1', participant: member1Jid, fromMe: false },
      message: { conversation: 'You are a gandu person' }
    };
    await handleUpsertMessage(sock, msg1);

    assert(sock.deletedMessages.some(d => d.key.id === 'MSG_BAD_1'), 'Offending badword message 1 must be deleted');
    let warnState = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warnState.count, 1, 'Warning strike 1 must be recorded');

    // Strike 2
    const msg2 = {
      key: { remoteJid: groupJid, id: 'MSG_BAD_2', participant: member1Jid, fromMe: false },
      message: { conversation: 'Stop this bhenchod' }
    };
    await handleUpsertMessage(sock, msg2);
    warnState = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warnState.count, 2, 'Warning strike 2 must be recorded');

    // Strike 3
    const msg3 = {
      key: { remoteJid: groupJid, id: 'MSG_BAD_3', participant: member1Jid, fromMe: false },
      message: { conversation: 'What the loda' }
    };
    await handleUpsertMessage(sock, msg3);
    warnState = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warnState.count, 3, 'Warning strike 3 must be recorded');

    // Strike 4 -> Trigger Removal
    const msg4 = {
      key: { remoteJid: groupJid, id: 'MSG_BAD_4', participant: member1Jid, fromMe: false },
      message: { conversation: 'Shut up madarchod' }
    };
    await handleUpsertMessage(sock, msg4);

    assert(sock.removedParticipants.includes(member1Jid), 'Member must be removed on 4th strike');
    const finalWarn = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(finalWarn.count, 0, 'Warnings reset to 0 after removal');
  });

  // TEST 5: Anti Link enforcement (Cumulative with shared warning system)
  await runAsyncTest('TEST 5: Anti-Link cumulative enforcement with Shared Warning System', async () => {
    const sock = createMockSocket({ isBotAdmin: true });

    db.updateGroup(groupJid, g => {
      g.antilink = true;
      delete g.warnings[member1Number];
    });

    // Strike 1 via link
    const msgLink = {
      key: { remoteJid: groupJid, id: 'MSG_LINK_1', participant: member1Jid, fromMe: false },
      message: { conversation: 'Join my group chat.whatsapp.com/AbCdEfGhIjKlMnOpQrSt' }
    };
    await handleUpsertMessage(sock, msgLink);

    assert(sock.deletedMessages.some(d => d.key.id === 'MSG_LINK_1'), 'Link message must be deleted');
    const warn = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warn.count, 1, 'Link must increment shared warning counter to 1');
  });

  // TEST 6: Anti Spam enforcement (Flood & Duplicate)
  await runAsyncTest('TEST 6: Anti-Spam flood & duplicate detection with single-burst cooldown', async () => {
    const sock = createMockSocket({ isBotAdmin: true });

    db.updateGroup(groupJid, g => {
      g.antispam = true;
      delete g.warnings[member1Number];
    });

    // Clear trackers for a fresh test
    securityService.spamTracker.clear();
    securityService.spamIncidentCooldown.clear();

    // Send 3 identical messages rapidly (Duplicate spam)
    for (let i = 1; i <= 3; i++) {
      const spamMsg = {
        key: { remoteJid: groupJid, id: `MSG_SPAM_DUP_${i}`, participant: member1Jid, fromMe: false },
        message: { conversation: 'BUY CRYPTO NOW FAST' }
      };
      await handleUpsertMessage(sock, spamMsg);
    }

    const warn = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warn.count, 1, 'Duplicate spam incident must generate exactly 1 warning');

    // 4th identical message in the same burst cooldown window should be deleted without adding a second warning
    const spamMsg4 = {
      key: { remoteJid: groupJid, id: `MSG_SPAM_DUP_4`, participant: member1Jid, fromMe: false },
      message: { conversation: 'BUY CRYPTO NOW FAST' }
    };
    await handleUpsertMessage(sock, spamMsg4);
    const warnBurst = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warnBurst.count, 1, 'Immediate burst messages must not trigger duplicate warnings');
  });

  // TEST 7: Admin & Owner Exemptions
  await runAsyncTest('TEST 7: Admin & Owner exemptions (No deletion, no warnings)', async () => {
    const sock = createMockSocket({ isBotAdmin: true });

    db.updateGroup(groupJid, g => {
      g.antibadword = true;
      g.antilink = true;
      g.antispam = true;
      delete g.warnings[adminNumber];
      delete g.warnings[ownerNumber];
    });

    // Group Admin sends badword & link
    const adminMsg = {
      key: { remoteJid: groupJid, id: 'MSG_ADMIN_TEST', participant: adminJid, fromMe: false },
      message: { conversation: 'Admin test https://google.com gandu' }
    };
    await handleUpsertMessage(sock, adminMsg);

    assert(!sock.deletedMessages.some(d => d.key.id === 'MSG_ADMIN_TEST'), 'Admin message must NOT be deleted');
    const adminWarn = securityService.getWarnings(groupJid, adminNumber);
    assert.strictEqual(adminWarn.count, 0, 'Admin must never receive warning strikes');

    // Owner sends badword & link
    const ownerMsg = {
      key: { remoteJid: groupJid, id: 'MSG_OWNER_TEST', participant: ownerJid, fromMe: false },
      message: { conversation: 'Owner test chat.whatsapp.com/1234567890123456 bc' }
    };
    await handleUpsertMessage(sock, ownerMsg);

    assert(!sock.deletedMessages.some(d => d.key.id === 'MSG_OWNER_TEST'), 'Owner message must NOT be deleted');
    const ownerWarn = securityService.getWarnings(groupJid, ownerNumber);
    assert.strictEqual(ownerWarn.count, 0, 'Owner must never receive warning strikes');
  });

  // TEST 8: Bot non-admin behavior
  await runAsyncTest('TEST 8: Bot not admin graceful behavior (No false claims)', async () => {
    clearGroupMetadataCache();
    const sockNonAdmin = createMockSocket({ isBotAdmin: false });

    db.updateGroup(groupJid, g => {
      g.antibadword = true;
      delete g.warnings[member1Number];
    });

    const msg = {
      key: { remoteJid: groupJid, id: 'MSG_NON_ADMIN', participant: member1Jid, fromMe: false },
      message: { conversation: 'Offensive word gandu' }
    };
    await handleUpsertMessage(sockNonAdmin, msg);

    // Bot is not admin, so it cannot delete other messages
    assert.strictEqual(sockNonAdmin.deletedMessages.length, 0, 'Non-admin bot must not delete messages');
    // Warning should still be recorded
    const warn = securityService.getWarnings(groupJid, member1Number);
    assert.strictEqual(warn.count, 1, 'Warning should still be recorded');
    // Notification message should indicate bot needs admin privileges
    const botReply = sockNonAdmin.sentMessages.find(m => m.payload && m.payload.text)?.payload?.text || '';
    assert(botReply.includes('Bot needs Admin') || botReply.includes('Admin'), 'Bot must notify group of admin requirement');
  });

  // TEST 9: Commands .antibadword, .antispam, .antilink, .warnings, .resetwarn
  await runAsyncTest('TEST 9: Security commands execution (.antibadword, .antispam, .antilink, .warnings, .resetwarn)', async () => {
    clearGroupMetadataCache();
    commandHandler.clearCooldowns();
    securityService.spamTracker.clear();
    securityService.spamIncidentCooldown.clear();
    const sock = createMockSocket({ isBotAdmin: true });

    // 1. Admin turns .antibadword on
    const cmd1 = {
      key: { remoteJid: groupJid, id: 'CMD_1', participant: adminJid, fromMe: false },
      message: { conversation: '.antibadword on' }
    };
    await handleUpsertMessage(sock, cmd1);
    assert.strictEqual(db.getGroup(groupJid).antibadword, true);

    // 2. Admin checks status
    commandHandler.clearCooldowns();
    const cmdStatus = {
      key: { remoteJid: groupJid, id: 'CMD_STATUS', participant: adminJid, fromMe: false },
      message: { conversation: '.antibadword status' }
    };
    await handleUpsertMessage(sock, cmdStatus);
    const statusReply = sock.sentMessages.slice(-1)[0]?.payload?.text || '';
    assert(statusReply.includes('ENABLED (ON)'), 'Status reply must report ENABLED');

    // 3. Admin turns .antilink on
    commandHandler.clearCooldowns();
    const cmdLink = {
      key: { remoteJid: groupJid, id: 'CMD_LINK', participant: adminJid, fromMe: false },
      message: { conversation: '.antilink on' }
    };
    await handleUpsertMessage(sock, cmdLink);
    assert.strictEqual(db.getGroup(groupJid).antilink, true);

    // 4. Admin turns .antispam on
    commandHandler.clearCooldowns();
    const cmdSpam = {
      key: { remoteJid: groupJid, id: 'CMD_SPAM', participant: adminJid, fromMe: false },
      message: { conversation: '.antispam on' }
    };
    await handleUpsertMessage(sock, cmdSpam);
    assert.strictEqual(db.getGroup(groupJid).antispam, true);

    // 5. Add a warning to member1, then check .warnings
    commandHandler.clearCooldowns();
    securityService.addWarning(groupJid, member1Number, { category: 'badword', reason: 'Abuse' });
    const cmdWarnings = {
      key: { remoteJid: groupJid, id: 'CMD_WARNS', participant: member1Jid, fromMe: false },
      message: { conversation: '.warnings' }
    };
    await handleUpsertMessage(sock, cmdWarnings);
    const warnReply = sock.sentMessages.slice(-1)[0]?.payload?.text || '';
    assert(warnReply.includes('Active Strikes'), 'Warnings command must display strike count');

    // 6. Admin runs .resetwarn @member1
    commandHandler.clearCooldowns();
    const cmdReset = {
      key: { remoteJid: groupJid, id: 'CMD_RESET', participant: adminJid, fromMe: false },
      message: { conversation: `.resetwarn @${member1Number}` }
    };
    await handleUpsertMessage(sock, cmdReset);
    assert.strictEqual(securityService.getWarnings(groupJid, member1Number).count, 0, 'Strikes must be reset to 0');
  });

  // TEST 10: Persistence across restarts
  await runAsyncTest('TEST 10: Settings & warnings persistent across bot restarts in database.json', async () => {
    // Set settings in group
    db.updateGroup(groupJid, g => {
      g.antibadword = true;
      g.antilink = true;
      g.antispam = true;
      g.warnings[member1Number] = {
        count: 2,
        history: [{ category: 'badword', reason: 'Test abuse', timestamp: Date.now() }]
      };
    });
    db.db.saveNow();

    // Reload database directly from disk file
    const raw = fs.readFileSync(path.join(process.cwd(), 'data', 'database.json'), 'utf8');
    const diskData = JSON.parse(raw);
    const diskGroup = diskData.groups[groupJid];

    assert.strictEqual(diskGroup.antibadword, true, 'antibadword must be persisted in database.json');
    assert.strictEqual(diskGroup.antilink, true, 'antilink must be persisted in database.json');
    assert.strictEqual(diskGroup.antispam, true, 'antispam must be persisted in database.json');
    assert.strictEqual(diskGroup.warnings[member1Number].count, 2, 'Warning strike count must be persisted in database.json');
  });

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(' ALL 10 GROUP SECURITY TESTS PASSED! ✅  ');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
})();
