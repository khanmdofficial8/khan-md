/**
 * KHAN MD — Comprehensive Test Suite for IP Intelligence (.ipinfo)
 * Developer: MOAZZAM
 */

const assert = require('assert');
const pluginLoader = require('../src/core/pluginLoader');
const commandHandler = require('../src/core/commandHandler');
const menuGenerator = require('../src/menus/menuGenerator');
const ipinfoService = require('../src/services/ipinfoService');
const config = require('../src/config/config');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD IPINFO (.ipinfo) OSINT TEST SUITE');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  function record(name, condition, extraInfo = '') {
    total++;
    if (condition) {
      console.log(`✅ TEST ${total}: ${name} — PASSED`);
      passed++;
    } else {
      console.error(`❌ TEST ${total}: ${name} — FAILED`);
      if (extraInfo) console.error(`   Details: ${extraInfo}`);
      process.exitCode = 1;
    }
  }

  // 1. Load Plugins
  pluginLoader.loadAll();

  // Helper for mock WhatsApp socket
  const createMockSocket = () => {
    const sentMessages = [];
    return {
      sentMessages,
      user: { id: '923447363056:7@s.whatsapp.net' },
      sendMessage: async (jid, payload, options) => {
        const text = typeof payload === 'string' ? payload : (payload.text || '');
        sentMessages.push({ jid, payload, text, options });
        return { key: { id: `mock-${Date.now()}` } };
      }
    };
  };

  // Helper to dispatch through actual WhatsApp Bot CommandHandler
  const dispatchCommand = async (body, isGroup = false, senderNumber = '923447363056') => {
    const mockSock = createMockSocket();
    const from = isGroup ? '120363000000000000@g.us' : `${senderNumber}@s.whatsapp.net`;
    const messageInfo = {
      from,
      sender: `${senderNumber}@s.whatsapp.net`,
      senderNumber,
      body,
      isGroup,
      groupMetadata: isGroup ? { id: from, subject: 'Cyber OSINT Group' } : null,
      isSenderOwner: true,
      isSenderAdmin: isGroup,
      isBotAdminUser: false
    };

    await commandHandler.handle({
      sock: mockSock,
      rawMessage: { key: { remoteJid: from, id: `msg-${Date.now()}`, fromMe: false } },
      messageInfo
    });

    return mockSock.sentMessages.map(m => m.text).join('\n');
  };

  // -------------------------------------------------------------
  // TEST 1: Command Registration & Aliases
  // -------------------------------------------------------------
  const cmd = pluginLoader.getCommand('ipinfo');
  record('Command .ipinfo is registered in PluginLoader', Boolean(cmd));
  record('Command .ipinfo belongs to "cyber" category with "all" permission',
    Boolean(cmd) && cmd.category === 'cyber' && cmd.permission === 'all'
  );
  record('Command aliases resolve properly (.ip, .geoip, .iplookup, .ipcheck)',
    pluginLoader.getCommand('ip')?.name === 'ipinfo' &&
    pluginLoader.getCommand('geoip')?.name === 'ipinfo' &&
    pluginLoader.getCommand('iplookup')?.name === 'ipinfo' &&
    pluginLoader.getCommand('ipcheck')?.name === 'ipinfo'
  );

  // -------------------------------------------------------------
  // TEST 4: Cyber Menu Integration
  // -------------------------------------------------------------
  const cyberMenuText = menuGenerator.generateCategoryMenu('cyber', pluginLoader);
  record('.cybermenu includes .ipinfo naturally alongside existing commands',
    cyberMenuText.includes('.ipinfo') &&
    cyberMenuText.includes('.changedomain') &&
    cyberMenuText.includes('.iptrack')
  );

  // -------------------------------------------------------------
  // TEST 5: Input Validation — Missing Argument
  // -------------------------------------------------------------
  {
    const replyEmpty = await dispatchCommand('.ipinfo');
    record('Missing argument returns full usage and example card',
      replyEmpty.includes('IPINFO USAGE') &&
      replyEmpty.includes('.ipinfo 8.8.8.8') &&
      replyEmpty.includes('MOAZZAM')
    );
  }

  // -------------------------------------------------------------
  // TEST 6: Input Validation — Invalid IP Addresses
  // -------------------------------------------------------------
  {
    const check1 = ipinfoService.validateIp('not.an.ip');
    const check2 = ipinfoService.validateIp('999.999.999.999');
    const check3 = ipinfoService.validateIp('1.2.3.4.5');

    record('validateIp rejects malformed IP formats with clear errors',
      !check1.valid && !check2.valid && !check3.valid
    );
  }

  // -------------------------------------------------------------
  // TEST 7: Input Validation — Private, Loopback & Bogon Addresses
  // -------------------------------------------------------------
  {
    const p1 = ipinfoService.validateIp('127.0.0.1');
    const p2 = ipinfoService.validateIp('192.168.1.1');
    const p3 = ipinfoService.validateIp('10.0.0.5');
    const p4 = ipinfoService.validateIp('172.16.5.5');
    const p5 = ipinfoService.validateIp('169.254.1.1');
    const p6 = ipinfoService.validateIp('100.64.1.1');
    const p7 = ipinfoService.validateIp('::1');
    const p8 = ipinfoService.validateIp('fc00::1');

    record('validateIp rejects private, loopback, CGNAT, link-local, and ULA IPv6',
      !p1.valid && p1.isPrivate &&
      !p2.valid && p2.isPrivate &&
      !p3.valid && p3.isPrivate &&
      !p4.valid && p4.isPrivate &&
      !p5.valid && p5.isPrivate &&
      !p6.valid && p6.isPrivate &&
      !p7.valid && p7.isPrivate &&
      !p8.valid && p8.isPrivate
    );
  }

  // -------------------------------------------------------------
  // TEST 8: Live Lookup — Valid Public IPv4 (8.8.8.8)
  // -------------------------------------------------------------
  {
    const res = await ipinfoService.lookupIp('8.8.8.8');
    record('lookupIp resolves public IPv4 (8.8.8.8) with country, ISP, and ASN',
      res.success === true &&
      res.data.ip === '8.8.8.8' &&
      res.data.version === 'IPv4' &&
      res.data.country.includes('United States') &&
      res.data.isp.toLowerCase().includes('google') &&
      res.data.asn.includes('15169')
    );
  }

  // -------------------------------------------------------------
  // TEST 9: Live Lookup — Valid Public IPv6 (2606:4700:4700::1111)
  // -------------------------------------------------------------
  {
    const res = await ipinfoService.lookupIp('2606:4700:4700::1111');
    record('lookupIp resolves public IPv6 (2606:4700:4700::1111) correctly',
      res.success === true &&
      res.data.version === 'IPv6' &&
      res.data.country.includes('United States') &&
      res.data.isp.toLowerCase().includes('cloudflare')
    );
  }

  // -------------------------------------------------------------
  // TEST 10: In-Memory Caching (Rate-Limit Protection)
  // -------------------------------------------------------------
  {
    const secondLookup = await ipinfoService.lookupIp('8.8.8.8');
    record('Repeated lookup for 8.8.8.8 is served immediately from cache',
      secondLookup.success === true &&
      secondLookup.cached === true
    );
  }

  // -------------------------------------------------------------
  // TEST 11: Official Tor Project DNSEL Integration
  // -------------------------------------------------------------
  {
    const torGoogle = await ipinfoService.checkTorExitNode('8.8.8.8');
    record('Tor Project DNSEL correctly identifies non-Tor public IP',
      torGoogle === false
    );
  }

  // -------------------------------------------------------------
  // TEST 12: Formatting & Notice Disclaimer
  // -------------------------------------------------------------
  {
    const res = await ipinfoService.lookupIp('1.1.1.1');
    const card = ipinfoService.formatIpIntelligenceCard(res.data);
    record('WhatsApp response card contains all required OSINT fields & disclaimer',
      card.includes('IP INTELLIGENCE') &&
      card.includes('IP Address:') &&
      card.includes('IP Version:') &&
      card.includes('Country:') &&
      card.includes('ISP:') &&
      card.includes('ASN:') &&
      card.includes('VPN:') &&
      card.includes('Proxy:') &&
      card.includes('Tor Exit Node:') &&
      card.includes('Hosting / Datacenter:') &&
      card.includes('Geolocation is approximate') &&
      card.includes('Developer: MOAZZAM')
    );
  }

  // -------------------------------------------------------------
  // TEST 13: WhatsApp Command Dispatch in Private Chat
  // -------------------------------------------------------------
  {
    const replyPrivate = await dispatchCommand('.ipinfo 1.1.1.1', false);
    record('Command executes and responds cleanly in Private WhatsApp chat',
      replyPrivate.includes('IP INTELLIGENCE') &&
      replyPrivate.includes('1.1.1.1') &&
      replyPrivate.includes('Cloudflare')
    );
  }

  // -------------------------------------------------------------
  // TEST 14: WhatsApp Command Dispatch in Group Chat
  // -------------------------------------------------------------
  {
    const replyGroup = await dispatchCommand('.ipinfo 8.8.8.8', true);
    record('Command executes and responds cleanly in Group WhatsApp chat',
      replyGroup.includes('IP INTELLIGENCE') &&
      replyGroup.includes('8.8.8.8') &&
      replyGroup.includes('Google')
    );
  }

  // -------------------------------------------------------------
  // TEST 15: Clean Handling of Private IP via WhatsApp Command
  // -------------------------------------------------------------
  {
    const replyPrivateIp = await dispatchCommand('.ipinfo 192.168.0.1', false);
    record('Private IP query via WhatsApp returns friendly error without crash',
      replyPrivateIp.includes('private network') &&
      replyPrivateIp.includes('RFC 1918')
    );
  }

  // -------------------------------------------------------------
  // TEST 16: Clean Handling of Invalid IP via WhatsApp Command
  // -------------------------------------------------------------
  {
    const replyInvalidIp = await dispatchCommand('.ipinfo not-an-ip-string', false);
    record('Invalid IP query via WhatsApp returns helpful syntax error',
      replyInvalidIp.includes('Invalid IP address format') &&
      replyInvalidIp.includes('.ipinfo 8.8.8.8')
    );
  }

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed/total)*100)}%)`);
  console.log('================================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
