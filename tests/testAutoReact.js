const assert = require('assert');
const path = require('path');
const fs = require('fs');
const config = require('../src/config/config');
const db = require('../src/database/db');
const pluginLoader = require('../src/core/pluginLoader');
const autoReactService = require('../src/services/autoReactService');
const { handleUpsertMessage } = require('../src/core/messageHandler');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('   RUNNING AUTO REACT SYSTEM TESTS       ');
console.log('            KHAN MD BOT                  ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// Load plugins
pluginLoader.loadAll();

const mockSocketFactory = () => {
  const sentReactions = [];
  const sentMessages = [];

  const sock = {
    user: { id: '923447363056:5@s.whatsapp.net', name: 'KHAN MD' },
    sentReactions,
    sentMessages,
    sendMessage: async (jid, content, options) => {
      if (content && content.react) {
        sentReactions.push({ jid, react: content.react, options });
      } else {
        sentMessages.push({ jid, content, options });
      }
      return { key: { id: `bot-msg-${Date.now()}` } };
    }
  };

  return sock;
};

// Helper to wait for the async reaction queue to flush
const waitForQueue = async (timeoutMs = 1500) => {
  const start = Date.now();
  while (autoReactService.queue.length > 0 && Date.now() - start < timeoutMs) {
    await new Promise(r => setTimeout(r, 50));
  }
  // Allow final tick
  await new Promise(r => setTimeout(r, 100));
};

(async () => {
  try {
    const autoreactCmd = pluginLoader.getCommand('autoreact');
    assert(autoreactCmd, 'FAIL: .autoreact command not found in plugin registry');
    console.log('✅ [PASS] .autoreact command successfully registered in registry');

    // TEST 1: Verify non-owner cannot toggle Auto React
    console.log('Testing TEST 1: Non-owner permission check...');
    let nonOwnerReply = '';
    const nonOwnerMock = {
      text: 'on',
      args: ['on'],
      reply: async (msg) => { nonOwnerReply = msg; },
      isSenderOwner: false
    };
    await autoreactCmd.execute(nonOwnerMock);
    assert(nonOwnerReply.includes('Only the configured owner'), 'Non-owner must be rejected');
    console.log('✅ [PASS] Non-owner blocked from toggling Auto React');

    // TEST 2: Owner can check status
    console.log('Testing TEST 2: Status display check...');
    let statusReply = '';
    await autoreactCmd.execute({
      text: 'status',
      args: ['status'],
      reply: async (msg) => { statusReply = msg; },
      isSenderOwner: false
    });
    assert(statusReply.includes('KHAN MD AUTO REACT'), 'Status card missing');
    assert(statusReply.includes('Auto React:'), 'Status indicator missing');
    console.log('✅ [PASS] Auto React status card displayed properly');

    // TEST 3: Owner enables Auto React (.autoreact on)
    console.log('Testing TEST 3: Owner enables Auto React...');
    let ownerReply = '';
    await autoreactCmd.execute({
      text: 'on',
      args: ['on'],
      reply: async (msg) => { ownerReply = msg; },
      isSenderOwner: true
    });
    assert(ownerReply.includes('ENABLED (ON)'), 'Enable response missing confirmation');
    assert(autoReactService.isEnabled() === true, 'autoReactService must be enabled');
    assert(db.getSettings().automation.autoreact === true, 'Database settings must persist enabled state');
    console.log('✅ [PASS] Auto React enabled globally and persisted in database');

    // Socket instance for message simulation
    const mockSock = mockSocketFactory();

    // TEST 4: Send regular text message from a private chat
    console.log('Testing TEST 4: Text message from private account...');
    mockSock.sentReactions.length = 0;
    const textMsg = {
      key: {
        remoteJid: '923123456789@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_TEXT_001'
      },
      message: {
        conversation: 'Hello bhai kya haal hain'
      }
    };
    await handleUpsertMessage(mockSock, textMsg);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, 1, 'Text message should receive exactly 1 reaction');
    assert.strictEqual(mockSock.sentReactions[0].jid, '923123456789@s.whatsapp.net');
    assert.strictEqual(mockSock.sentReactions[0].react.key.id, 'MSG_TEXT_001');
    const firstEmoji = mockSock.sentReactions[0].react.text;
    assert(autoReactService.getAvailableEmojis().includes(firstEmoji), `Reaction emoji ${firstEmoji} must be in allowed list`);
    console.log(`✅ [PASS] Text message received reaction: ${firstEmoji}`);

    // TEST 5: Send photo message (without text)
    console.log('Testing TEST 5: Photo message...');
    const photoMsg = {
      key: {
        remoteJid: '923987654321@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_PHOTO_002'
      },
      message: {
        imageMessage: {
          mimetype: 'image/jpeg',
          fileLength: '12345'
        }
      }
    };
    await handleUpsertMessage(mockSock, photoMsg);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, 2, 'Photo message must receive a reaction');
    const photoReaction = mockSock.sentReactions[1];
    assert.strictEqual(photoReaction.react.key.id, 'MSG_PHOTO_002');
    console.log(`✅ [PASS] Photo message received reaction: ${photoReaction.react.text}`);

    // TEST 6: Send video message
    console.log('Testing TEST 6: Video message...');
    const videoMsg = {
      key: {
        remoteJid: '923987654321@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_VIDEO_003'
      },
      message: {
        videoMessage: {
          caption: 'check out this cool video 🔥',
          mimetype: 'video/mp4'
        }
      }
    };
    await handleUpsertMessage(mockSock, videoMsg);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, 3, 'Video message must receive a reaction');
    const videoReaction = mockSock.sentReactions[2];
    assert.strictEqual(videoReaction.react.key.id, 'MSG_VIDEO_003');
    console.log(`✅ [PASS] Video message received reaction: ${videoReaction.react.text}`);

    // TEST 7: Send voice note (PTT audio)
    console.log('Testing TEST 7: Voice note (audio)...');
    const voiceMsg = {
      key: {
        remoteJid: '923112233445@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_VOICE_004'
      },
      message: {
        audioMessage: {
          mimetype: 'audio/ogg; codecs=opus',
          ptt: true
        }
      }
    };
    await handleUpsertMessage(mockSock, voiceMsg);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, 4, 'Voice note message must receive a reaction');
    const voiceReaction = mockSock.sentReactions[3];
    assert.strictEqual(voiceReaction.react.key.id, 'MSG_VOICE_004');
    console.log(`✅ [PASS] Voice note received reaction: ${voiceReaction.react.text}`);

    // TEST 8: Send messages from multiple group members (admins & non-admins)
    console.log('Testing TEST 8: Messages in Groups from multiple members...');
    const groupJid = '1234567890-987654@g.us';
    const member1Msg = {
      key: {
        remoteJid: groupJid,
        participant: '923001112222@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_GRP_005'
      },
      message: {
        conversation: 'haha that was so funny lol 😂'
      }
    };
    const member2Msg = {
      key: {
        remoteJid: groupJid,
        participant: '923003334444@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_GRP_006'
      },
      message: {
        stickerMessage: {
          url: 'https://example.com/sticker.webp'
        }
      }
    };

    await handleUpsertMessage(mockSock, member1Msg);
    await handleUpsertMessage(mockSock, member2Msg);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, 6, 'Both group messages must receive reactions');
    assert.strictEqual(mockSock.sentReactions[4].react.key.id, 'MSG_GRP_005');
    assert.strictEqual(mockSock.sentReactions[4].react.text, '😂', 'Humor message should context-match 😂');
    assert.strictEqual(mockSock.sentReactions[5].react.key.id, 'MSG_GRP_006');
    console.log(`✅ [PASS] Group members received individual reactions: ${mockSock.sentReactions[4].react.text}, ${mockSock.sentReactions[5].react.text}`);

    // TEST 9: Verify variety of reactions used
    console.log('Testing TEST 9: Verifying different emojis used across conversations...');
    const reactionsUsed = new Set(mockSock.sentReactions.map(r => r.react.text));
    assert(reactionsUsed.size >= 2, 'Must use multiple different emojis across conversations');
    console.log(`✅ [PASS] Verified emoji variety used: ${Array.from(reactionsUsed).join(' ')}`);

    // TEST 10: User's own sent messages (fromMe: true) from phone receive reactions, while bot code replies are ignored
    console.log('Testing TEST 10: User phone messages (fromMe) vs Bot code replies...');
    // Simulate user sending message from phone
    const userPhoneMsg = {
      key: {
        remoteJid: '923123456789@s.whatsapp.net',
        fromMe: true, // Sent by user from their phone
        id: 'MSG_USER_PHONE_01'
      },
      message: { conversation: 'Ok' }
    };
    await handleUpsertMessage(mockSock, userPhoneMsg);
    await waitForQueue();
    assert.strictEqual(mockSock.sentReactions.length, 7, 'User phone sent message (fromMe) MUST receive a reaction');
    console.log(`✅ [PASS] User phone message (fromMe: true) reacted with: ${mockSock.sentReactions[6].react.text}`);

    // Simulate bot software generating an outgoing reply
    autoReactService.recordBotMessageId('MSG_BOT_REPLY_02');
    const botOwnReplyMsg = {
      key: {
        remoteJid: '923123456789@s.whatsapp.net',
        fromMe: true,
        id: 'MSG_BOT_REPLY_02'
      },
      message: { conversation: 'Bot automated reply card' }
    };
    const broadcastMsg = {
      key: {
        remoteJid: 'status@broadcast',
        fromMe: false,
        id: 'MSG_STATUS_BC'
      },
      message: { conversation: 'Broadcast status' }
    };
    const reactionLoopMsg = {
      key: {
        remoteJid: '923123456789@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_REACTION_EVT'
      },
      message: {
        reactionMessage: { text: '👍', key: { id: 'MSG_TEXT_001' } }
      }
    };

    const countBefore = mockSock.sentReactions.length;
    await handleUpsertMessage(mockSock, botOwnReplyMsg);
    await handleUpsertMessage(mockSock, broadcastMsg);
    await handleUpsertMessage(mockSock, reactionLoopMsg);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, countBefore, 'Bot automated reply, broadcast, and reaction events must NOT trigger reactions');
    console.log('✅ [PASS] Bot automated replies, status broadcasts, and reaction events cleanly ignored');

    // TEST 11: Owner disables Auto React (.autoreact off)
    console.log('Testing TEST 11: Owner disables Auto React...');
    let offReply = '';
    await autoreactCmd.execute({
      text: 'off',
      args: ['off'],
      reply: async (msg) => { offReply = msg; },
      isSenderOwner: true
    });
    assert(offReply.includes('DISABLED (OFF)'), 'Disable response missing confirmation');
    assert(autoReactService.isEnabled() === false, 'autoReactService must be disabled');
    assert(db.getSettings().automation.autoreact === false, 'Database must persist disabled state');

    // Send a message now that Auto React is OFF
    const newMsgWhenOff = {
      key: {
        remoteJid: '923123456789@s.whatsapp.net',
        fromMe: false,
        id: 'MSG_WHEN_OFF_007'
      },
      message: { conversation: 'Are reactions off now?' }
    };
    await handleUpsertMessage(mockSock, newMsgWhenOff);
    await waitForQueue();

    assert.strictEqual(mockSock.sentReactions.length, countBefore, 'No reactions must be sent when Auto React is OFF');
    console.log('✅ [PASS] Auto React stopped immediately when disabled');

    // TEST 12: Persistent settings survival (Simulate restart)
    console.log('Testing TEST 12: Persistent settings across restarts...');
    // Re-enable
    autoReactService.setEnabled(true);
    db.saveNow();

    // Verify file on disk
    const dbFilePath = path.join(config.dataDir, 'database.json');
    const diskContent = JSON.parse(fs.readFileSync(dbFilePath, 'utf8'));
    assert.strictEqual(diskContent.settings.automation.autoreact, true, 'Disk database must reflect enabled setting');

    // Re-init db object from disk
    db.init();
    assert.strictEqual(db.getSettings().automation.autoreact, true, 'Reloaded database must preserve Auto React state');
    console.log('✅ [PASS] Persistent settings verified across bot restarts');

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(' ALL 12 AUTO REACT TESTS PASSED! ✅      ');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exit(1);
  }
})();
