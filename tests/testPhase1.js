const assert = require('assert');
const path = require('path');
const config = require('../src/config/config');
const pluginLoader = require('../src/core/pluginLoader');
const permissions = require('../src/core/permissions');
const commandHandler = require('../src/core/commandHandler');
const { extractMessageBody } = require('../src/core/messageHandler');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('   RUNNING PHASE 1 AUTOMATED TESTS       ');
console.log('          KHAN MD BOT                    ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

let passedTests = 0;
let totalTests = 0;

const runTest = async (description, testFn) => {
  totalTests++;
  try {
    await testFn();
    console.log(`✅ [PASS] ${description}`);
    passedTests++;
  } catch (err) {
    console.error(`❌ [FAIL] ${description}`);
    console.error(`   Reason: ${err.message}`);
    throw err;
  }
};

(async () => {
  // TEST 1: Config Validation
  await runTest('Configuration properties and branding', () => {
    assert(config.botName.includes('KHAN MD'));
    assert.strictEqual(config.developerName, 'MOAZZAM');
    assert(config.branding.includes('MOAZZAM'));
    assert.strictEqual(config.prefix, '.');
    assert(Array.isArray(config.ownerNumbers));
    assert(config.ownerNumbers.length > 0);
  });

  // TEST 2: Plugin Loader
  await runTest('Plugin Loader: loading and discovery', () => {
    const stats = pluginLoader.loadAll();
    assert(stats.commandCount >= 6, `Expected at least 6 commands, found ${stats.commandCount}`);
    assert(stats.categories.includes('info'));
    assert(stats.categories.includes('ai'));
  });

  // TEST 3: Specific Phase 1 Commands
  await runTest('Verify presence of required Phase 1 commands', () => {
    const required = ['ping', 'menu', 'help', 'alive', 'info', 'owner'];
    for (const cmdName of required) {
      const cmd = pluginLoader.getCommand(cmdName);
      assert(cmd, `Command '${cmdName}' was not loaded!`);
      assert(typeof cmd.execute === 'function', `Command '${cmdName}' is missing execute function!`);
    }
  });

  // TEST 4: Aliases Resolution
  await runTest('Aliases resolution in Plugin Loader', () => {
    assert.strictEqual(pluginLoader.getCommand('p')?.name, 'ping');
    assert.strictEqual(pluginLoader.getCommand('status')?.name, 'alive');
    assert.strictEqual(pluginLoader.getCommand('botinfo')?.name, 'info');
    assert.strictEqual(pluginLoader.getCommand('creator')?.name, 'owner');
  });

  // TEST 5: Permission Engine Unit Tests
  await runTest('Permission utilities (isOwner, isGroup, isGroupAdmin, isBotAdmin)', () => {
    const ownerJid = `${config.ownerNumbers[0]}@s.whatsapp.net`;
    const randomUser = '1234567890@s.whatsapp.net';
    const groupJid = '123456789-987654@g.us';

    assert.strictEqual(permissions.isOwner(ownerJid, config), true);
    assert.strictEqual(permissions.isOwner(randomUser, config), false);
    assert.strictEqual(permissions.isGroup(groupJid), true);
    assert.strictEqual(permissions.isGroup(randomUser), false);

    const participants = [
      { id: '1111111111@s.whatsapp.net', admin: 'admin' },
      { id: '2222222222@s.whatsapp.net', admin: 'superadmin' },
      { id: '3333333333@s.whatsapp.net', admin: null }
    ];

    assert.strictEqual(permissions.isGroupAdmin(participants, '1111111111@s.whatsapp.net'), true);
    assert.strictEqual(permissions.isGroupAdmin(participants, '3333333333@s.whatsapp.net'), false);
    assert.strictEqual(permissions.isBotAdmin(participants, '2222222222@s.whatsapp.net'), true);
    assert.strictEqual(permissions.isBotAdmin(participants, '3333333333@s.whatsapp.net'), false);
  });

  // TEST 6: Message Body Extraction
  await runTest('Message body extraction from different message formats', () => {
    assert.strictEqual(extractMessageBody({ message: { conversation: '.ping' } }), '.ping');
    assert.strictEqual(extractMessageBody({ message: { extendedTextMessage: { text: '.menu' } } }), '.menu');
    assert.strictEqual(extractMessageBody({ message: { imageMessage: { caption: '.sticker' } } }), '.sticker');
  });

  // Mock Socket for Command Execution Tests
  const createMockSocket = () => {
    const sentMessages = [];
    return {
      sentMessages,
      sendMessage: async (jid, content, options) => {
        sentMessages.push({ jid, content, options });
        return { messageId: 'mock-123' };
      }
    };
  };

  // TEST 7: Execute .ping
  await runTest('Execution of .ping command', async () => {
    const mockSock = createMockSocket();
    const pingPlugin = pluginLoader.getCommand('ping');
    await pingPlugin.execute({
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config
    });
    assert(mockSock.sentMessages.length > 0);
    const sentText = mockSock.sentMessages[0].content.text;
    assert(sentText.includes('PONG!'));
    assert(sentText.includes('Response Speed'));
    assert(sentText.includes('POWERED BY MOAZZAM'));
  });

  // TEST 8: Execute .alive
  await runTest('Execution of .alive command', async () => {
    const mockSock = createMockSocket();
    const alivePlugin = pluginLoader.getCommand('alive');
    await alivePlugin.execute({
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config
    });
    const sentText = mockSock.sentMessages[0].content.text;
    assert(sentText.includes('KHAN MD'));
    assert(sentText.includes('MOAZZAM'));
    assert(sentText.includes('Online'));
    assert(sentText.includes('Uptime'));
  });

  // TEST 9: Execute .info
  await runTest('Execution of .info command', async () => {
    const mockSock = createMockSocket();
    const infoPlugin = pluginLoader.getCommand('info');
    await infoPlugin.execute({
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config,
      pluginLoader
    });
    const sentText = mockSock.sentMessages[0].content.text;
    assert(sentText.includes('SYSTEM INFO'));
    assert(sentText.includes('Node.js'));
    assert(sentText.includes('RAM Usage'));
  });

  // TEST 10: Execute .owner
  await runTest('Execution of .owner command', async () => {
    const mockSock = createMockSocket();
    const ownerPlugin = pluginLoader.getCommand('owner');
    await ownerPlugin.execute({
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config
    });
    const sentText = mockSock.sentMessages[0].content.text;
    assert(sentText.includes('OWNER CONTACT'));
    assert(sentText.includes('MOAZZAM'));
  });

  // TEST 11: Execute .help (General and Specific)
  await runTest('Execution of .help command', async () => {
    const mockSock = createMockSocket();
    const helpPlugin = pluginLoader.getCommand('help');

    // General help
    await helpPlugin.execute({
      args: [],
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config,
      pluginLoader
    });
    let sentText = mockSock.sentMessages[0].content.text;
    assert(sentText.includes('HELP CENTER'));
    assert(sentText.includes('.menu'));

    // Specific command help
    await helpPlugin.execute({
      args: ['ping'],
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config,
      pluginLoader
    });
    sentText = mockSock.sentMessages[1].content.text;
    assert(sentText.includes('COMMAND: PING'));
    assert(sentText.includes('.ping'));
  });

  // TEST 12: Dynamic .menu Generation
  await runTest('Dynamic .menu generation with all requirements', async () => {
    const mockSock = createMockSocket();
    const menuPlugin = pluginLoader.getCommand('menu');
    await menuPlugin.execute({
      reply: (text) => mockSock.sendMessage('test@s.whatsapp.net', { text }),
      config,
      pluginLoader
    });

    const menuOutput = mockSock.sentMessages[0].content.text;

    // Check Official Branding
    assert(menuOutput.includes('KHAN MD'), 'Menu must contain KHAN MD');
    assert(menuOutput.includes('POWERED BY MOAZZAM'), 'Menu must contain POWERED BY MOAZZAM');
    assert(menuOutput.includes('MOAZZAM'), 'Menu must display developer');

    // Check Required Metadata fields
    assert(menuOutput.toLowerCase().includes('status:'), 'Menu must contain Bot Status');
    assert(menuOutput.toLowerCase().includes('uptime:'), 'Menu must contain Uptime');
    assert(menuOutput.toLowerCase().includes('total commands:'), 'Menu must contain Total Commands');

    // Check ALL 7 Active Category Menu Commands listed in Main Menu
    const requiredCategoryMenus = [
      '.mainmenu', '.aimenu', '.musicmenu', '.downloadmenu', '.groupmenu',
      '.securitymenu', '.funmenu'
    ];
    for (const catMenu of requiredCategoryMenus) {
      assert(menuOutput.includes(catMenu), `Main menu must list ${catMenu}`);
    }
  });

  // TEST 13: Command Handler end-to-end pipeline
  await runTest('Command Handler pipeline with cooldown and permissions', async () => {
    const mockSock = createMockSocket();

    // Regular non-owner message
    const messageInfo = {
      from: '9876543210@s.whatsapp.net',
      sender: '9876543210@s.whatsapp.net',
      senderNumber: '9876543210',
      body: '.ping',
      isGroup: false,
      groupMetadata: null,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    // First execution succeeds
    await commandHandler.handle({
      sock: mockSock,
      rawMessage: { key: { remoteJid: messageInfo.from } },
      messageInfo
    });
    assert.strictEqual(mockSock.sentMessages.length, 1);
    assert(mockSock.sentMessages[0].content.text.includes('PONG!'));

    // Immediate second execution triggers cooldown
    await commandHandler.handle({
      sock: mockSock,
      rawMessage: { key: { remoteJid: messageInfo.from } },
      messageInfo
    });
    assert.strictEqual(mockSock.sentMessages.length, 2);
    assert(mockSock.sentMessages[1].content.text.includes('Cooldown'));
  });

  // TEST 14: Web Dashboard Server Status API
  await runTest('Web Dashboard Server API endpoints', async () => {
    const { app } = require('../src/web/server');
    const http = require('http');

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;

    const data = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/api/status`, (res) => {
        let raw = '';
        res.on('data', chunk => raw += chunk);
        res.on('end', () => resolve(JSON.parse(raw)));
      }).on('error', reject);
    });

    server.close();

    assert(data.botName.includes('KHAN MD'));
    assert.strictEqual(data.developer, 'MOAZZAM');
    assert(data.branding.includes('MOAZZAM'));
    assert(typeof data.totalCommands === 'number');
    assert(data.totalCommands >= 6);
  });

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(` ALL PHASE 1 TESTS PASSED: ${passedTests}/${totalTests} ✅`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
})();
