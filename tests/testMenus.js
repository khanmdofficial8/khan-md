const assert = require('assert');
const config = require('../src/config/config');
const pluginLoader = require('../src/core/pluginLoader');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('    RUNNING 7 ACTIVE MENU COMMAND TESTS  ');
console.log('          KHAN MD BOT                    ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

pluginLoader.loadAll();

const createMockSocket = () => {
  const sentMessages = [];
  return {
    sentMessages,
    sendMessage: async (jid, content, options) => {
      sentMessages.push({ jid, content, options });
      return { messageId: 'mock-msg' };
    }
  };
};

(async () => {
  const mockSock = createMockSocket();
  const reply = (text) => mockSock.sendMessage('test@s.whatsapp.net', { text });

  // 1. Test Master .menu
  const menuCmd = pluginLoader.getCommand('menu');
  assert(menuCmd, '.menu command missing');
  await menuCmd.execute({ reply, pluginLoader, config });
  const mainMenuText = mockSock.sentMessages.pop().content.text;

  assert(mainMenuText.includes('KHAN MD'));
  assert(mainMenuText.includes('POWERED BY MOAZZAM'));
  assert(mainMenuText.includes('MOAZZAM'));

  const menuList = [
    'mainmenu', 'aimenu', 'musicmenu', 'downloadmenu', 'groupmenu',
    'securitymenu', 'funmenu'
  ];

  for (const menuName of menuList) {
    assert(mainMenuText.includes(`.${menuName}`), `Master menu must include .${menuName}`);
  }
  console.log('✅ [PASS] Master .menu lists all 7 category menus');

  // 2. Test Each Category Menu Command
  for (const cat of config.categories) {
    const cmd = pluginLoader.getCommand(cat.menuCmd);
    assert(cmd, `Category menu command .${cat.menuCmd} is not registered!`);
    await cmd.execute({ args: [], reply, pluginLoader, config });
    const output = mockSock.sentMessages.pop().content.text;

    assert(output.includes(config.botName), `${cat.menuCmd} must contain bot name`);
    assert(output.includes(config.branding), `${cat.menuCmd} must contain branding`);
    assert(output.includes(cat.name.toUpperCase()), `${cat.menuCmd} must contain category title`);
    console.log(`✅ [PASS] .${cat.menuCmd} generated cleanly for category '${cat.id}'`);
  }

  // 3. Test .download alias of .downloadmenu
  const dlAlias = pluginLoader.getCommand('download');
  assert(dlAlias, '.download alias missing');
  assert.strictEqual(dlAlias.name, 'downloadmenu');
  await dlAlias.execute({ args: [], reply, pluginLoader, config });
  const dlOutput = mockSock.sentMessages.pop().content.text;
  assert(dlOutput.includes('MEDIA DOWNLOADER'), '.download alias must render MEDIA DOWNLOADER menu');
  console.log('✅ [PASS] .download alias properly executes .downloadmenu');

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(' ALL 7 MENU COMMAND TESTS PASSED! ✅     ');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
})();
