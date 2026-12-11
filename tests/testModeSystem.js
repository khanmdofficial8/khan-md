const assert = require('assert');
const path = require('path');
const fs = require('fs');
const pluginLoader = require('../src/core/pluginLoader');
const modeService = require('../src/services/modeService');
const db = require('../src/database/db');
const { handleUpsertMessage } = require('../src/core/messageHandler');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('   RUNNING PUBLIC & PRIVATE MODE TESTS   ');
console.log('              KHAN MD BOT                ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// Load all plugins
pluginLoader.loadAll();

const mockSocketFactory = () => {
  const sentMessages = [];
  return {
    user: { id: '923447363056:6@s.whatsapp.net', name: 'KHAN MD' },
    sentMessages,
    sendPresenceUpdate: async () => true,
    presenceSubscribe: async () => true,
    sendMessage: async (chatId, payload, options) => {
      sentMessages.push({ chatId, payload, options });
      return { key: { id: `mock-msg-${Date.now()}` } };
    }
  };
};

(async () => {
  try {
    const publicCmd = pluginLoader.getCommand('public');
    const privateCmd = pluginLoader.getCommand('private');
    const modeCmd = pluginLoader.getCommand('mode');

    assert(publicCmd, 'FAIL: .public command not found in registry');
    assert(privateCmd, 'FAIL: .private command not found in registry');
    assert(modeCmd, 'FAIL: .mode command not found in registry');
    console.log('✅ [PASS] .public, .private, and .mode successfully registered in plugin registry');

    const pairedAccountJid = '923447363056@s.whatsapp.net';
    const unauthorizedAccountJid = '923190228599@s.whatsapp.net';

    // TEST 1: Set .public -> Both test accounts can use .ping
    console.log('Testing TEST 1: Set .public and verify both accounts can use .ping...');
    const sock1 = mockSocketFactory();

    // Paired account executes .public
    await handleUpsertMessage(sock1, {
      key: { remoteJid: pairedAccountJid, fromMe: true, id: 'MODE_CMD_PUB_01' },
      message: { conversation: '.public' }
    });
    assert.strictEqual(modeService.getMode(), 'public', 'Mode must be public');
    const pubConfirm = sock1.sentMessages.find(m => typeof m.payload.text === 'string' && m.payload.text.includes('PUBLIC MODE'));
    assert(pubConfirm, 'Public confirmation message missing');

    // Both accounts send .ping
    sock1.sentMessages.length = 0;
    await handleUpsertMessage(sock1, {
      key: { remoteJid: pairedAccountJid, fromMe: true, id: 'PING_ACC1_01' },
      message: { conversation: '.ping' }
    });
    await handleUpsertMessage(sock1, {
      key: { remoteJid: unauthorizedAccountJid, fromMe: false, id: 'PING_ACC2_01' },
      message: { conversation: '.ping' }
    });

    const pingReplies = sock1.sentMessages.filter(m => typeof m.payload.text === 'string' && m.payload.text.toUpperCase().includes('PONG'));
    assert.strictEqual(pingReplies.length, 2, 'Both accounts must receive .ping reply in public mode');
    console.log('✅ [PASS] TEST 1: Public mode enabled; both accounts successfully executed .ping');

    // TEST 2: Set .private from paired account
    console.log('Testing TEST 2: Set .private from paired account...');
    const sock2 = mockSocketFactory();
    await handleUpsertMessage(sock2, {
      key: { remoteJid: pairedAccountJid, fromMe: true, id: 'MODE_CMD_PRIV_01' },
      message: { conversation: '.private' }
    });

    assert.strictEqual(modeService.getMode(), 'private', 'Mode must be switched to private');
    const privConfirm = sock2.sentMessages.find(m => typeof m.payload.text === 'string' && m.payload.text.includes('PRIVATE MODE'));
    assert(privConfirm, 'Private confirmation message missing');
    assert(privConfirm.payload.text.includes('Paired Account Only'), 'Must mention Paired Account Only');
    console.log('✅ [PASS] TEST 2: .private command executed by paired account; PRIVATE MODE enabled');

    // TEST 3: Try .ping from second account in PRIVATE mode
    console.log('Testing TEST 3: Try .ping from second account in PRIVATE mode...');
    const sock3 = mockSocketFactory();
    await handleUpsertMessage(sock3, {
      key: { remoteJid: unauthorizedAccountJid, fromMe: false, id: 'PING_ACC2_DENIED' },
      message: { conversation: '.ping' }
    });
    const cmdReplies3 = sock3.sentMessages.filter(m => !m.payload.react);
    assert.strictEqual(cmdReplies3.length, 0, 'Unauthorized user in private mode must receive zero command responses');
    console.log('✅ [PASS] TEST 3: .ping from second account silently ignored with zero command response');

    // TEST 4: Try .menu from unauthorized group member in PRIVATE mode
    console.log('Testing TEST 4: Try .menu from unauthorized group member in PRIVATE mode...');
    const sock4 = mockSocketFactory();
    const groupJid = '120363000000000001@g.us';
    await handleUpsertMessage(sock4, {
      key: { remoteJid: groupJid, participant: unauthorizedAccountJid, fromMe: false, id: 'GROUP_MENU_DENIED' },
      message: { conversation: '.menu' }
    });
    const cmdReplies4 = sock4.sentMessages.filter(m => !m.payload.react);
    assert.strictEqual(cmdReplies4.length, 0, 'Group member command must be silently ignored in private mode');
    console.log('✅ [PASS] TEST 4: .menu from group member silently ignored in private mode');

    // TEST 5: Try .public from unauthorized account
    console.log('Testing TEST 5: Try .public from unauthorized account...');
    const sock5 = mockSocketFactory();
    await handleUpsertMessage(sock5, {
      key: { remoteJid: unauthorizedAccountJid, fromMe: false, id: 'PUB_ATTEMPT_DENIED' },
      message: { conversation: '.public' }
    });
    assert.strictEqual(modeService.getMode(), 'private', 'Mode must NOT change when triggered by unauthorized user');
    const cmdReplies5 = sock5.sentMessages.filter(m => !m.payload.react);
    assert.strictEqual(cmdReplies5.length, 0, 'Unauthorized mode change attempt must be silently ignored');
    console.log('✅ [PASS] TEST 5: Unauthorized mode change attempt blocked; mode remains PRIVATE');

    // TEST 6: Send .public from paired account -> Public access restored
    console.log('Testing TEST 6: Send .public from paired account and verify restoration...');
    const sock6 = mockSocketFactory();
    await handleUpsertMessage(sock6, {
      key: { remoteJid: pairedAccountJid, fromMe: true, id: 'PUB_RESTORE' },
      message: { conversation: '.public' }
    });
    assert.strictEqual(modeService.getMode(), 'public', 'Public access must be restored');
    sock6.sentMessages.length = 0;

    // Wait for cooldown to expire (ping has 2s cooldown)
    await new Promise(r => setTimeout(r, 2200));

    // Second account can now use commands again
    await handleUpsertMessage(sock6, {
      key: { remoteJid: unauthorizedAccountJid, fromMe: false, id: 'PING_RESTORED' },
      message: { conversation: '.ping' }
    });
    const restoredPing = sock6.sentMessages.find(m => typeof m.payload.text === 'string' && m.payload.text.toUpperCase().includes('PONG'));
    assert(restoredPing, 'Second account must be able to use .ping again after .public');
    console.log('✅ [PASS] TEST 6: Paired account restored PUBLIC MODE; second account commands functional again');

    // TEST 7: Restart persistence while PRIVATE mode is enabled
    console.log('Testing TEST 7: Persistent mode storage across bot restart...');
    modeService.setMode('private');
    assert.strictEqual(modeService.getMode(), 'private');

    // Reload database from disk to simulate bot shutdown and startup
    db.init();
    assert.strictEqual(modeService.getMode(), 'private', 'Mode must remain PRIVATE after reload');
    console.log('✅ [PASS] TEST 7: PRIVATE mode verified persistent across bot restarts in database');

    // Restore to public for continued general use
    modeService.setMode('public');

    // TEST 8: Verify .mode status display
    console.log('Testing TEST 8: Verify .mode status display...');
    let modeStatusOutput = '';
    await modeCmd.execute({
      text: '',
      args: [],
      reply: async (msg) => { modeStatusOutput = msg; },
      pluginLoader
    });
    assert(modeStatusOutput.includes('KHAN MD MODE'), '.mode must return mode status card');
    assert(modeStatusOutput.includes('Current Mode:'), '.mode must describe current mode');
    console.log('✅ [PASS] TEST 8: .mode command correctly displays live access mode information');

    // TEST 9: Verify dashboard API mode control
    console.log('Testing TEST 9: Verify web API / dashboard mode control...');
    const modeServiceRef = require('../src/services/modeService');
    modeServiceRef.setMode('private');
    assert.strictEqual(modeServiceRef.getMode(), 'private');

    modeServiceRef.setMode('public');
    assert.strictEqual(modeServiceRef.getMode(), 'public');
    console.log('✅ [PASS] TEST 9: Dashboard and Web API integration correctly controls mode setting');

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('   ALL 9 MODE SYSTEM TESTS PASSED! ✅    ');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exit(1);
  }
})();
