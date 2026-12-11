/**
 * KHAN MD — Premium Automatic Welcome System Verification Suite
 * Developer: MOAZZAM
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const welcomeCmd = require('../src/commands/security/welcome');
const welcomeService = require('../src/services/welcomeService');
const channelPromotionService = require('../src/services/channelPromotionService');
const commandHandler = require('../src/core/commandHandler');
const pluginLoader = require('../src/core/pluginLoader');
const db = require('../src/database/index');
const config = require('../src/config/config');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD AUTOMATIC WELCOME SYSTEM TEST SUITE');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  function record(name, condition) {
    total++;
    if (condition) {
      passed++;
      console.log(`✅ TEST ${total}: ${name} — PASSED`);
    } else {
      console.error(`❌ TEST ${total}: ${name} — FAILED`);
      process.exitCode = 1;
    }
  }

  pluginLoader.loadAll();

  const GROUP_A = '120363999111222333@g.us';
  const GROUP_B = '120363999444555666@g.us';
  const BOT_JID = '923447363056:7@s.whatsapp.net';
  const BOT_LID = '18172157657131:7@lid';

  // Reset test groups cleanly
  db.updateGroup(GROUP_A, g => { g.welcome = false; });
  db.updateGroup(GROUP_B, g => { g.welcome = false; });
  db.saveNow();

  // --- TEST 1: .welcome (status check without toggling) ---
  {
    let replyMsg = '';
    await welcomeCmd.execute({
      args: [],
      from: GROUP_A,
      reply: async (m) => { replyMsg = m; },
      config
    });

    const stillDisabled = db.getGroup(GROUP_A).welcome === false;
    record(
      '.welcome (no args) displays current status without toggling state',
      stillDisabled && replyMsg.includes('DISABLED') && replyMsg.includes('WELCOME SYSTEM STATUS')
    );
  }

  // --- TEST 2: .welcome on enables & persists ---
  {
    let replyMsg = '';
    await welcomeCmd.execute({
      args: ['on'],
      from: GROUP_A,
      reply: async (m) => { replyMsg = m; },
      config
    });

    const isEnabled = db.getGroup(GROUP_A).welcome === true;
    const isGroupBStillOff = db.getGroup(GROUP_B).welcome === false;
    record(
      '.welcome on enables per-group setting without affecting other groups',
      isEnabled && isGroupBStillOff && replyMsg.includes('ENABLED ✅')
    );
  }

  // --- TEST 3: Non-admin blocked by permission system ---
  {
    const sent = [];
    const mockSock = {
      sendMessage: async (jid, content) => {
        sent.push({ jid, content });
        return { key: { id: 'MOCK_1' } };
      }
    };

    await commandHandler.handle({
      sock: mockSock,
      rawMessage: { key: { remoteJid: GROUP_A, id: 'CMD_1' } },
      messageInfo: {
        from: GROUP_A,
        sender: '923001119999@s.whatsapp.net',
        senderNumber: '923001119999',
        body: '.welcome off',
        isGroup: true,
        groupMetadata: { id: GROUP_A, subject: 'Test Group A', participants: [] },
        isSenderOwner: false,
        isSenderAdmin: false,
        isBotAdminUser: true
      }
    });

    const stillEnabled = db.getGroup(GROUP_A).welcome === true;
    record(
      'Non-admin users cannot change .welcome settings',
      stillEnabled && sent.length === 1 && sent[0].content.text.includes('Group Administrators')
    );
  }

  // --- TEST 4: Single new member join (Baileys v7 object participant) + real mention + WebP sticker ---
  {
    welcomeService.recentWelcomes.clear();
    const dispatched = [];

    const mockSock = {
      user: { id: BOT_JID, lid: BOT_LID },
      groupMetadata: async () => ({
        id: GROUP_A,
        subject: 'KHAN MD Testers',
        participants: []
      }),
      sendMessage: async (jid, content, options = {}) => {
        dispatched.push({ jid, content, options });
        return { key: { remoteJid: jid, fromMe: true, id: `MSG_${dispatched.length}` } };
      }
    };

    // Wrap with real channelPromotionService to verify end-to-end integration!
    channelPromotionService.wrapSocket(mockSock);

    const res = await welcomeService.handleParticipantsUpdate(mockSock, {
      id: GROUP_A,
      action: 'add',
      participants: [
        { id: '1999888777666@lid', phoneNumber: '923001234567@s.whatsapp.net' }
      ]
    });

    const welcomeDispatch = dispatched.find(d => Buffer.isBuffer(d.content.image) && typeof d.content.caption === 'string');
    const stickerDispatch = dispatched.find(d => Buffer.isBuffer(d.content.sticker));

    const captionText = welcomeDispatch?.content?.caption || '';
    const hasMention = captionText.includes('*Assalam-o-Alaikum* @923001234567!') && captionText.includes('𝐆𝐔𝐑𝐔 𝐉𝐈');
    const hasMentionedJid = Array.isArray(welcomeDispatch?.content?.contextInfo?.mentionedJid) &&
      welcomeDispatch.content.contextInfo.mentionedJid.includes('923001234567@s.whatsapp.net');
    const hasChannelJid = welcomeDispatch?.content?.contextInfo?.forwardedNewsletterMessageInfo?.newsletterJid === '120363433034449857@newsletter';
    const isValidWebP = stickerDispatch &&
      stickerDispatch.content.sticker.slice(0, 4).toString() === 'RIFF' &&
      stickerDispatch.content.sticker.slice(8, 12).toString() === 'WEBP';

    record(
      'Single new member join sends welcome image + bold GURU JI caption with @mention, Channel JID & WebP sticker',
      res.handled === true &&
      res.welcomedCount === 1 &&
      res.stickerSent === true &&
      hasMention &&
      hasMentionedJid &&
      hasChannelJid &&
      isValidWebP
    );
  }

  // --- TEST 5: Duplicate join event / reconnect replay does NOT send duplicate welcome ---
  {
    const dispatched = [];
    const mockSock = {
      user: { id: BOT_JID, lid: BOT_LID },
      groupMetadata: async () => ({ id: GROUP_A, subject: 'KHAN MD Testers', participants: [] }),
      sendMessage: async (jid, content) => {
        dispatched.push({ jid, content });
        return { key: { id: 'DUP_1' } };
      }
    };

    const res = await welcomeService.handleParticipantsUpdate(mockSock, {
      id: GROUP_A,
      action: 'add',
      participants: ['923001234567@s.whatsapp.net']
    });

    record(
      'Duplicate/replay participant-add event does not send duplicate welcome',
      res.handled === false && res.reason === 'no_eligible_new_members' && dispatched.length === 0
    );
  }

  // --- TEST 6: Multiple members joining simultaneously ---
  {
    welcomeService.recentWelcomes.clear();
    const dispatched = [];
    const mockSock = {
      user: { id: BOT_JID, lid: BOT_LID },
      groupMetadata: async () => ({ id: GROUP_A, subject: 'KHAN MD Testers', participants: [] }),
      sendMessage: async (jid, content, options = {}) => {
        dispatched.push({ jid, content, options });
        return { key: { id: `MULTI_${dispatched.length}` } };
      }
    };

    const res = await welcomeService.handleParticipantsUpdate(mockSock, {
      id: GROUP_A,
      action: 'add',
      participants: [
        '923111111111@s.whatsapp.net',
        { id: '222333444555@lid', phoneNumber: '923222222222@s.whatsapp.net' },
        BOT_JID // Bot itself should be excluded
      ]
    });

    const welcomeMsg = dispatched.find(d => Buffer.isBuffer(d.content.image) && typeof d.content.caption === 'string');
    const stickerMsg = dispatched.find(d => Buffer.isBuffer(d.content.sticker));

    record(
      'Simultaneous multiple members tagged together while excluding bot itself',
      res.handled === true &&
      res.welcomedCount === 2 &&
      welcomeMsg.content.caption.includes('@923111111111') &&
      welcomeMsg.content.caption.includes('@923222222222') &&
      !welcomeMsg.content.caption.includes('@923447363056') &&
      welcomeMsg.content.mentions.length === 2 &&
      Boolean(stickerMsg)
    );
  }

  // --- TEST 7: .welcome off disables automatic welcome ---
  {
    welcomeService.recentWelcomes.clear();
    await welcomeCmd.execute({
      args: ['off'],
      from: GROUP_A,
      reply: async () => {},
      config
    });

    const dispatched = [];
    const mockSock = {
      user: { id: BOT_JID, lid: BOT_LID },
      sendMessage: async (jid, content) => {
        dispatched.push({ jid, content });
        return { key: { id: 'OFF_1' } };
      }
    };

    const res = await welcomeService.handleParticipantsUpdate(mockSock, {
      id: GROUP_A,
      action: 'add',
      participants: ['923333333333@s.whatsapp.net']
    });

    record(
      '.welcome off stops automatic welcome messages',
      db.getGroup(GROUP_A).welcome === false &&
      res.handled === false &&
      res.reason === 'welcome_disabled' &&
      dispatched.length === 0
    );
  }

  // --- TEST 8: Persistence across bot restart (re-reading database.json from disk) ---
  {
    await welcomeCmd.execute({
      args: ['on'],
      from: GROUP_A,
      reply: async () => {},
      config
    });

    const rawDisk = JSON.parse(fs.readFileSync(path.join(config.dataDir, 'database.json'), 'utf8'));
    const persistedA = rawDisk.groups[GROUP_A]?.welcome === true;
    const persistedB = rawDisk.groups[GROUP_B]?.welcome === false;

    record(
      'Per-group welcome settings persist on disk across bot restarts',
      persistedA && persistedB
    );
  }

  // --- TEST 9: Sticker send failure does not crash welcome text delivery ---
  {
    welcomeService.recentWelcomes.clear();
    const dispatched = [];
    const mockSock = {
      user: { id: BOT_JID, lid: BOT_LID },
      groupMetadata: async () => ({ id: GROUP_A, subject: 'Resilience Group', participants: [] }),
      sendMessage: async (jid, content) => {
        if (content.sticker) {
          throw new Error('Simulated sticker upload timeout');
        }
        dispatched.push({ jid, content });
        return { key: { id: 'RESILIENT_1' } };
      }
    };

    const res = await welcomeService.handleParticipantsUpdate(mockSock, {
      id: GROUP_A,
      action: 'add',
      participants: ['923444444444@s.whatsapp.net']
    });

    record(
      'Sticker delivery failure is caught gracefully without crashing welcome flow',
      res.handled === true && res.stickerSent === false && dispatched.length === 1
    );
  }

  // Clean up test groups from database
  delete db.db.data.groups[GROUP_A];
  delete db.db.data.groups[GROUP_B];
  db.saveNow();

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('================================================================');
}

runTests();
