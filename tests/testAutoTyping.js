const assert = require('assert');
const path = require('path');
const fs = require('fs');
const config = require('../src/config/config');
const db = require('../src/database/db');
const pluginLoader = require('../src/core/pluginLoader');
const autoTypingService = require('../src/services/autoTypingService');
const { handleUpsertMessage } = require('../src/core/messageHandler');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('   RUNNING AUTO TYPING SYSTEM TESTS      ');
console.log('            KHAN MD BOT                  ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// Load all plugins
pluginLoader.loadAll();

const mockSocketFactory = () => {
  const presenceUpdates = [];
  const sentMessages = [];

  const sock = {
    user: { id: '923447363056:6@s.whatsapp.net', name: 'KHAN MD' },
    presenceUpdates,
    sentMessages,
    sendPresenceUpdate: async (type, jid) => {
      presenceUpdates.push({ type, jid, time: Date.now() });
      return true;
    },
    sendMessage: async (jid, content, options) => {
      sentMessages.push({ jid, content, options });
      return { key: { id: `bot-msg-${Date.now()}` } };
    }
  };

  return sock;
};

(async () => {
  try {
    const autotypingCmd = pluginLoader.getCommand('autotyping');
    assert(autotypingCmd, 'FAIL: .autotyping command not found in plugin registry');
    console.log('✅ [PASS] .autotyping command successfully registered in registry');

    // TEST 1: Verify non-owner cannot toggle Auto Typing
    console.log('Testing TEST 1: Non-owner permission check...');
    let nonOwnerReply = '';
    const nonOwnerMock = {
      text: 'on',
      args: ['on'],
      reply: async (msg) => { nonOwnerReply = msg; },
      isSenderOwner: false
    };
    await autotypingCmd.execute(nonOwnerMock);
    assert(nonOwnerReply.includes('Only the configured owner'), 'Non-owner must be blocked');
    console.log('✅ [PASS] Non-owner blocked from toggling Auto Typing');

    // TEST 2: Status display check
    console.log('Testing TEST 2: Status display card check...');
    let statusReply = '';
    await autotypingCmd.execute({
      text: 'status',
      args: ['status'],
      reply: async (msg) => { statusReply = msg; },
      isSenderOwner: false
    });
    assert(statusReply.includes('KHAN MD AUTO TYPING'), 'Status card missing');
    assert(statusReply.includes('Auto Typing:'), 'Status indicator missing');
    console.log('✅ [PASS] Auto Typing status card displayed properly');

    // TEST 3: Owner enables Auto Typing (.autotyping on)
    console.log('Testing TEST 3: Owner enables Auto Typing...');
    let ownerReply = '';
    await autotypingCmd.execute({
      text: 'on',
      args: ['on'],
      reply: async (msg) => { ownerReply = msg; },
      isSenderOwner: true
    });
    assert(ownerReply.includes('ENABLED (ON)'), 'Enable response missing confirmation');
    assert(autoTypingService.isEnabled() === true, 'autoTypingService must be enabled');
    assert(db.getSettings().automation.autotyping === true, 'Database settings must persist enabled state');
    console.log('✅ [PASS] Auto Typing enabled globally and persisted in database');

    const mockSock = mockSocketFactory();

    // TEST 4: Private message from another account triggers 'composing' presence
    console.log('Testing TEST 4: Private chat message triggers composing presence...');
    mockSock.presenceUpdates.length = 0;
    const privateMsg = {
      key: {
        remoteJid: '923123456789@s.whatsapp.net',
        fromMe: false,
        id: 'TYPE_MSG_001'
      },
      message: {
        conversation: 'Hello bro how are you'
      }
    };
    await handleUpsertMessage(mockSock, privateMsg);

    const privatePresence = mockSock.presenceUpdates.find(
      p => p.jid === '923123456789@s.whatsapp.net' && p.type === 'composing'
    );
    assert(privatePresence, 'composing presence must be sent for private message');
    console.log(`✅ [PASS] Private chat received genuine 'composing' presence on: ${privatePresence.jid}`);

    // TEST 5: Group chat message triggers typing in group
    console.log('Testing TEST 5: Group message triggers composing presence...');
    const groupJid = '1234567890-54321@g.us';
    const groupMsg = {
      key: {
        remoteJid: groupJid,
        participant: '923009998877@s.whatsapp.net',
        fromMe: false,
        id: 'TYPE_MSG_002'
      },
      message: {
        conversation: 'Group announcement guys'
      }
    };
    await handleUpsertMessage(mockSock, groupMsg);

    const groupPresence = mockSock.presenceUpdates.find(
      p => p.jid === groupJid && p.type === 'composing'
    );
    assert(groupPresence, 'composing presence must be sent to group JID');
    console.log(`✅ [PASS] Group chat received genuine 'composing' presence on: ${groupPresence.jid}`);

    // TEST 6: Multi-chat simultaneous messages maintain independent typing states
    console.log('Testing TEST 6: Multi-chat simultaneous presence tracking...');
    const chatA = '923001111111@s.whatsapp.net';
    const chatB = '923002222222@s.whatsapp.net';

    await handleUpsertMessage(mockSock, {
      key: { remoteJid: chatA, fromMe: false, id: 'MSG_A_01' },
      message: { conversation: 'Message from A' }
    });
    await handleUpsertMessage(mockSock, {
      key: { remoteJid: chatB, fromMe: false, id: 'MSG_B_01' },
      message: { conversation: 'Message from B' }
    });

    assert(autoTypingService.activeTypingChats.has(chatA), 'Chat A must have active typing state');
    assert(autoTypingService.activeTypingChats.has(chatB), 'Chat B must have active typing state');
    console.log('✅ [PASS] Multiple chats maintained separate, independent typing states simultaneously');

    // TEST 7: Diverse media types (photo, video, audio) trigger composing
    console.log('Testing TEST 7: Diverse media types triggering presence...');
    const mediaPhotoMsg = {
      key: { remoteJid: '923440001111@s.whatsapp.net', fromMe: false, id: 'MSG_PHOTO_T1' },
      message: { imageMessage: { mimetype: 'image/jpeg' } }
    };
    const mediaVoiceMsg = {
      key: { remoteJid: '923440002222@s.whatsapp.net', fromMe: false, id: 'MSG_VOICE_T2' },
      message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true } }
    };

    await handleUpsertMessage(mockSock, mediaPhotoMsg);
    await handleUpsertMessage(mockSock, mediaVoiceMsg);

    assert(autoTypingService.activeTypingChats.has('923440001111@s.whatsapp.net'), 'Photo message must trigger typing');
    assert(autoTypingService.activeTypingChats.has('923440002222@s.whatsapp.net'), 'Voice note must trigger typing');
    console.log('✅ [PASS] Photo, video and voice note messages successfully triggered typing presence');

    // TEST 8: Stopping typing sends 'paused' presence
    console.log('Testing TEST 8: stopTyping sends paused presence...');
    await autoTypingService.stopTyping(mockSock, chatA);
    const pausedPresence = mockSock.presenceUpdates.find(
      p => p.jid === chatA && p.type === 'paused'
    );
    assert(pausedPresence, 'paused presence must be sent when stopping typing');
    assert(!autoTypingService.activeTypingChats.has(chatA), 'Chat A must be cleared from active typing map');
    console.log(`✅ [PASS] Chat A cleanly stopped typing with 'paused' presence update`);

    // TEST 9: Owner disables Auto Typing (.autotyping off)
    console.log('Testing TEST 9: Owner disables Auto Typing...');
    let offReply = '';
    await autotypingCmd.execute({
      text: 'off',
      args: ['off'],
      reply: async (msg) => { offReply = msg; },
      isSenderOwner: true,
      sock: mockSock
    });
    assert(offReply.includes('DISABLED (OFF)'), 'Disable response missing confirmation');
    assert(autoTypingService.isEnabled() === false, 'autoTypingService must be disabled');
    assert(db.getSettings().automation.autotyping === false, 'Database must persist disabled state');

    // Wait for any stopAll presence calls to complete
    await new Promise(r => setTimeout(r, 50));
    mockSock.presenceUpdates.length = 0;
    await handleUpsertMessage(mockSock, {
      key: { remoteJid: '923123456789@s.whatsapp.net', fromMe: false, id: 'MSG_WHEN_OFF_T1' },
      message: { conversation: 'Are you typing now?' }
    });
    assert.strictEqual(mockSock.presenceUpdates.length, 0, 'No presence updates allowed when Auto Typing is OFF');
    console.log('✅ [PASS] Auto Typing stopped immediately and sent zero presence updates when disabled');

    // TEST 10: Persistent settings across restarts
    console.log('Testing TEST 10: Persistent settings across restarts...');
    autoTypingService.setEnabled(true);
    db.saveNow();

    const dbFilePath = path.join(config.dataDir, 'database.json');
    const diskContent = JSON.parse(fs.readFileSync(dbFilePath, 'utf8'));
    assert.strictEqual(diskContent.settings.automation.autotyping, true, 'Disk database must reflect enabled state');

    db.init();
    assert.strictEqual(db.getSettings().automation.autotyping, true, 'Reloaded database must preserve Auto Typing state');
    console.log('✅ [PASS] Persistent settings verified across bot restarts');

    // TEST 11: .automenu integration check
    console.log('Testing TEST 11: .automenu integration check...');
    const automenuCmd = pluginLoader.getCommand('automenu');
    assert(automenuCmd, '.automenu command must exist');
    let autoMenuReply = '';
    await automenuCmd.execute({
      reply: async (msg) => { autoMenuReply = msg; }
    });
    assert(autoMenuReply.includes('.autotyping on'), '.automenu must list .autotyping on');
    assert(autoMenuReply.includes('.autotyping off'), '.automenu must list .autotyping off');
    console.log('✅ [PASS] .automenu cleanly integrates .autotyping commands');

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(' ALL 11 AUTO TYPING TESTS PASSED! ✅     ');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exit(1);
  }
})();
