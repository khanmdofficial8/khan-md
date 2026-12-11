/**
 * KHAN MD — Comprehensive Automated Test Suite for .jid & Utility Menu
 * Developer: MOAZZAM
 */

const assert = require('assert');
const jidService = require('../src/services/jidService');
const jidCommand = require('../src/commands/utility/jid');
const utilityMenuCommand = require('../src/commands/utility/utilitymenu');
const menuGenerator = require('../src/menus/menuGenerator');
const pluginLoader = require('../src/core/pluginLoader');
const config = require('../src/config/config');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD WHATSAPP CHANNEL JID EXTRACTOR TESTS');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  function record(name, condition) {
    total++;
    if (condition) {
      console.log(`✅ TEST ${total}: ${name} — PASSED`);
      passed++;
    } else {
      console.error(`❌ TEST ${total}: ${name} — FAILED`);
      process.exitCode = 1;
    }
  }

  // Load plugins
  pluginLoader.loadAll();

  // Mock Baileys Socket
  const mockChannelData = {
    '0029VaTest123': {
      id: '120363297123456789@newsletter',
      name: 'Khan MD Official News'
    },
    '0029VaAnother456': {
      result: {
        id: '120363987654321000@newsletter',
        name: 'Tech Updates 2026'
      }
    }
  };

  let lastSentMessage = '';
  const mockSock = {
    user: { id: '923447363056:6@s.whatsapp.net' },
    newsletterMetadata: async (type, key) => {
      if (mockChannelData[key]) {
        return mockChannelData[key];
      }
      throw new Error('item-not-found');
    },
    sendMessage: async (jid, payload) => {
      lastSentMessage = typeof payload === 'string' ? payload : (payload.text || '');
      return { key: { remoteJid: jid, id: 'MSG_' + Date.now() }, message: payload };
    }
  };

  // -------------------------------------------------------------
  // TEST 1: Method A - Interactive Pending Link Mode
  // -------------------------------------------------------------
  {
    jidService.clearAllPending();
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    await jidCommand.execute({
      sock: mockSock,
      args: [],
      text: '',
      reply: mockReply,
      from: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233'
    });

    const isPending = jidService.hasPending('923001112233@s.whatsapp.net', '923001112233');
    record('Method A triggers prompt and activates pending state', 
      replyText.includes('Please send the WhatsApp Channel link') && isPending);
  }

  // -------------------------------------------------------------
  // TEST 2: Method A Resolution - Sending valid Channel Link
  // -------------------------------------------------------------
  {
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    const rawMessage = {
      key: { remoteJid: '923001112233@s.whatsapp.net', id: 'TEST_MSG_1' },
      message: { conversation: 'https://whatsapp.com/channel/0029VaTest123' }
    };

    const messageInfo = {
      from: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233',
      body: 'https://whatsapp.com/channel/0029VaTest123'
    };

    const handled = await jidService.handlePendingMessage({
      sock: mockSock,
      rawMessage,
      messageInfo
    });

    const isPendingCleared = !jidService.hasPending('923001112233@s.whatsapp.net', '923001112233');

    record('Method A processes channel link, extracts JID & clears pending state',
      handled &&
      isPendingCleared &&
      lastSentMessage.includes('120363297123456789@newsletter') &&
      lastSentMessage.includes('Khan MD Official News') &&
      lastSentMessage.includes('POWERED BY MOAZZAM'));
  }

  // -------------------------------------------------------------
  // TEST 3: Method B - Direct Mode (.jid LINK)
  // -------------------------------------------------------------
  {
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    await jidCommand.execute({
      sock: mockSock,
      args: ['https://www.whatsapp.com/channel/0029VaAnother456?context=preview'],
      text: 'https://www.whatsapp.com/channel/0029VaAnother456?context=preview',
      reply: mockReply,
      from: '923004445566@s.whatsapp.net',
      senderNumber: '923004445566'
    });

    record('Method B resolves channel link directly without requiring interactive prompt',
      replyText.includes('120363987654321000@newsletter') &&
      replyText.includes('Tech Updates 2026') &&
      replyText.includes('CHANNEL JID:'));
  }

  // -------------------------------------------------------------
  // TEST 4: Invalid URL Format Handling
  // -------------------------------------------------------------
  {
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    await jidCommand.execute({
      sock: mockSock,
      args: ['https://google.com/search?q=whatsapp'],
      text: 'https://google.com/search?q=whatsapp',
      reply: mockReply,
      from: '923004445566@s.whatsapp.net',
      senderNumber: '923004445566'
    });

    record('Rejects invalid URLs with helpful instructional error',
      replyText.includes('Invalid WhatsApp Channel link') &&
      replyText.includes('https://whatsapp.com/channel/'));
  }

  // -------------------------------------------------------------
  // TEST 5: WhatsApp Group Invite Link Rejection
  // -------------------------------------------------------------
  {
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    await jidCommand.execute({
      sock: mockSock,
      args: ['https://chat.whatsapp.com/ABC123GroupInviteCode'],
      text: 'https://chat.whatsapp.com/ABC123GroupInviteCode',
      reply: mockReply,
      from: '923004445566@s.whatsapp.net',
      senderNumber: '923004445566'
    });

    record('Detects WhatsApp group invite link and explicitly clarifies channel link is required',
      replyText.includes('WhatsApp Group invitation link, not a Channel link'));
  }

  // -------------------------------------------------------------
  // TEST 6: Simultaneous Multi-User Isolation
  // -------------------------------------------------------------
  {
    jidService.clearAllPending();

    // User 1 initiates in Group A
    jidService.setPending('120363GroupA@g.us', '923001111111');
    // User 2 initiates in Group A (same group, different user)
    jidService.setPending('120363GroupA@g.us', '923002222222');
    // User 3 initiates in Private Chat
    jidService.setPending('923003333333@s.whatsapp.net', '923003333333');

    const u1Pending = jidService.hasPending('120363GroupA@g.us', '923001111111');
    const u2Pending = jidService.hasPending('120363GroupA@g.us', '923002222222');
    const u3Pending = jidService.hasPending('923003333333@s.whatsapp.net', '923003333333');

    // Only clear User 2
    jidService.clearPending('120363GroupA@g.us', '923002222222');

    record('Supports simultaneous independent requests across chats and senders',
      u1Pending && u2Pending && u3Pending &&
      jidService.hasPending('120363GroupA@g.us', '923001111111') &&
      !jidService.hasPending('120363GroupA@g.us', '923002222222') &&
      jidService.hasPending('923003333333@s.whatsapp.net', '923003333333'));
  }

  // -------------------------------------------------------------
  // TEST 7: Expired / Unavailable Channel Error Handling
  // -------------------------------------------------------------
  {
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    await jidCommand.execute({
      sock: mockSock,
      args: ['https://whatsapp.com/channel/0029VaUnavailable999'],
      text: 'https://whatsapp.com/channel/0029VaUnavailable999',
      reply: mockReply,
      from: '923004445566@s.whatsapp.net',
      senderNumber: '923004445566'
    });

    record('Gracefully handles unavailable or not found channels from Baileys API',
      replyText.includes('Could not resolve WhatsApp Channel') &&
      replyText.includes('item-not-found'));
  }

  // -------------------------------------------------------------
  // TEST 8: Menu Integration - Quick Commands in .menu
  // -------------------------------------------------------------
  {
    const mainMenuText = menuGenerator.generateMainMenu(pluginLoader);
    record('Main .menu includes QUICK COMMANDS section featuring .jid',
      mainMenuText.includes('QUICK COMMANDS') &&
      mainMenuText.includes(`${config.prefix}jid`));
  }

  // -------------------------------------------------------------
  // TEST 9: Category Menu Integration - .utilitymenu
  // -------------------------------------------------------------
  {
    let replyText = '';
    const mockReply = async (msg) => { replyText = typeof msg === 'string' ? msg : msg.text; };

    await utilityMenuCommand.execute({
      reply: mockReply,
      pluginLoader
    });

    record('.utilitymenu renders Utility & Tools category directory containing .jid',
      replyText.includes('UTILITY') &&
      replyText.includes(`${config.prefix}jid`));
  }

  // -------------------------------------------------------------
  // TEST 10: Verified Command Registry & Aliases
  // -------------------------------------------------------------
  {
    const jidPlugin = pluginLoader.getCommand('jid');
    const cjidPlugin = pluginLoader.getCommand('cjid');
    const channeljidPlugin = pluginLoader.getCommand('channeljid');
    const findjidPlugin = pluginLoader.getCommand('findjid');

    record('Command registry recognizes .jid and all aliases (cjid, channeljid, findjid)',
      jidPlugin && jidPlugin.name === 'jid' &&
      cjidPlugin && cjidPlugin.name === 'jid' &&
      channeljidPlugin && channeljidPlugin.name === 'jid' &&
      findjidPlugin && findjidPlugin.name === 'jid');
  }

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('================================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
