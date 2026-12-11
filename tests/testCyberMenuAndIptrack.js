/**
 * KHAN MD — Comprehensive Test Suite for CYBER MENU & IPTRACK System
 * Developer: MOAZZAM
 */

const assert = require('assert');
const http = require('http');
const config = require('../src/config/config');
const pluginLoader = require('../src/core/pluginLoader');
const commandHandler = require('../src/core/commandHandler');
const menuGenerator = require('../src/menus/menuGenerator');
const iptrackService = require('../src/services/iptrackService');
const db = require('../src/database/db');
const { app } = require('../src/web/server');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD CYBER MENU & IPTRACK SYSTEM TESTS');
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

  // Temporarily ensure public mode during test execution
  const modeService = require('../src/services/modeService');
  const initialMode = modeService.getMode();
  modeService.setMode('public');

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
  const dispatchCommand = async (body, isOwner = true, senderNumber = '923447363056') => {
    const mockSock = createMockSocket();
    const from = `${senderNumber}@s.whatsapp.net`;
    const messageInfo = {
      from,
      sender: from,
      senderNumber,
      body,
      isGroup: false,
      groupMetadata: null,
      isSenderOwner: isOwner,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    await commandHandler.handle({
      sock: mockSock,
      rawMessage: { key: { remoteJid: from, id: `msg-${Date.now()}`, fromMe: isOwner } },
      messageInfo
    });

    return mockSock.sentMessages.map(m => m.text).join('\n');
  };

  // -------------------------------------------------------------
  // TEST 1: Command Registration & Aliases
  // -------------------------------------------------------------
  const cyberMenuCmd = pluginLoader.getCommand('cybermenu');
  const iptrackCmd = pluginLoader.getCommand('iptrack');
  record('Command .cybermenu is registered in PluginLoader', Boolean(cyberMenuCmd));
  record('Command .iptrack is registered in PluginLoader with owner permission', 
    Boolean(iptrackCmd) && iptrackCmd.permission === 'owner'
  );
  record('Command aliases resolve properly (.cyber, .iplink, .tracklink)',
    pluginLoader.getCommand('cyber')?.name === 'cybermenu' &&
    pluginLoader.getCommand('iplink')?.name === 'iptrack' &&
    pluginLoader.getCommand('tracklink')?.name === 'iptrack'
  );

  // -------------------------------------------------------------
  // TEST 4: .cybermenu Command Generation
  // -------------------------------------------------------------
  {
    const menuOutput = await dispatchCommand('.cybermenu', false, '923001234567');
    record('.cybermenu generates clean categorized menu with .iptrack entry',
      menuOutput.includes('CYBER MENU') &&
      menuOutput.includes('.iptrack') &&
      menuOutput.includes(config.botName) &&
      menuOutput.includes('REAL LINK ANALYTICS')
    );
  }

  // -------------------------------------------------------------
  // TEST 5: Owner Access Control for .iptrack
  // -------------------------------------------------------------
  {
    const replyNonOwner = await dispatchCommand('.iptrack https://example.com', false, '923999999999');
    record('Non-owners are strictly blocked with Access Denied notice',
      replyNonOwner.includes('ACCESS DENIED') || replyNonOwner.includes('Permission Required')
    );
  }

  // -------------------------------------------------------------
  // TEST 6: .iptrack help Subcommand
  // -------------------------------------------------------------
  {
    const replyHelp = await dispatchCommand('.iptrack help', true);
    record('.iptrack help displays full usage documentation',
      replyHelp.includes('IPTRACK HELP') &&
      replyHelp.includes('.iptrack <URL>') &&
      replyHelp.includes('.iptrack stats') &&
      replyHelp.includes('.iptrack delete')
    );
  }

  // -------------------------------------------------------------
  // TEST 7: Invalid URL Validation
  // -------------------------------------------------------------
  {
    const replyInvalid = await dispatchCommand('.iptrack javascript:alert(1)', true);
    const replyEmpty = await dispatchCommand('.iptrack not_a_url', true);
    record('Rejects invalid URLs, malicious schemes, and malformed inputs',
      replyInvalid.includes('ERROR') &&
      replyEmpty.includes('ERROR')
    );
  }

  // -------------------------------------------------------------
  // TEST 8: Valid Tracking Link Generation & Persistence
  // -------------------------------------------------------------
  let generatedId1 = null;
  let trackingUrl1 = null;
  {
    const replyValid = await dispatchCommand('.iptrack https://github.com', true);
    const idMatch = replyValid.match(/Tracking ID:\*\s+([A-Z0-9]+)/);
    generatedId1 = idMatch ? idMatch[1] : null;

    record('.iptrack creates tracking link and saves to database with unique ID',
      Boolean(generatedId1) &&
      replyValid.includes('https://github.com') &&
      Boolean(db.getIptrack(generatedId1))
    );

    trackingUrl1 = `${config.trackingBaseUrl}/t/${generatedId1}`;
  }

  // -------------------------------------------------------------
  // TEST 9: Multiple Tracking Links Support
  // -------------------------------------------------------------
  let generatedId2 = null;
  {
    const replyValid2 = await dispatchCommand('.iptrack https://wikipedia.org', true);
    const idMatch2 = replyValid2.match(/Tracking ID:\*\s+([A-Z0-9]+)/);
    generatedId2 = idMatch2 ? idMatch2[1] : null;

    record('Supports multiple distinct tracking links with unique IDs',
      Boolean(generatedId2) &&
      generatedId1 !== generatedId2 &&
      Boolean(db.getIptrack(generatedId2))
    );
  }

  // -------------------------------------------------------------
  // TEST 10: .iptrack list Subcommand
  // -------------------------------------------------------------
  {
    const replyList = await dispatchCommand('.iptrack list', true);
    record('.iptrack list shows all active tracking links for owner',
      replyList.includes('ACTIVE TRACKING LINKS') &&
      replyList.includes(generatedId1) &&
      replyList.includes(generatedId2)
    );
  }

  // -------------------------------------------------------------
  // Web Server Endpoints Testing (Auto-Redirect, Preserving Params)
  // -------------------------------------------------------------
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const testPort = server.address().port;
  const baseUrl = `http://127.0.0.1:${testPort}`;

  // Helper for HTTP requests
  const httpRequest = (path, method = 'GET', headers = {}) => {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(path, baseUrl);
      const req = http.request(parsedUrl, { method, headers }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.end();
    });
  };

  // -------------------------------------------------------------
  // TEST 11: GET /t/:id Automated Redirect & Query Param Preservation
  // -------------------------------------------------------------
  {
    const res = await httpRequest(`/t/${generatedId1}?utm_source=wa&test=123`);
    record('GET /t/:id automatically issues Refresh header & preserves URL parameters',
      res.status === 200 &&
      res.headers.refresh.includes('https://github.com/?utm_source=wa&test=123') &&
      res.body.includes('Forwarding to github.com') &&
      res.body.includes('utm_source=wa')
    );
  }

  // -------------------------------------------------------------
  // TEST 12: GET /t/INVALID_ID returns 404
  // -------------------------------------------------------------
  {
    const res = await httpRequest('/t/INVALID_CODE_999');
    record('GET /t/non-existent returns 404 Link Not Found page',
      res.status === 404 &&
      res.body.includes('Link Not Found')
    );
  }

  // -------------------------------------------------------------
  // TEST 13: IP Detection & Loopback Filtering
  // -------------------------------------------------------------
  {
    // Test direct loopback request (should NOT report 127.0.0.1 as public IP)
    const localReq = { headers: {}, socket: { remoteAddress: '127.0.0.1' }, ip: '127.0.0.1' };
    const localPublic = iptrackService.resolvePublicIp(localReq);
    record('Localhost 127.0.0.1 / ::1 is classified as Unavailable, never as public IP',
      localPublic === 'Unavailable' && iptrackService.isPrivateIp('127.0.0.1')
    );

    // Test reverse proxy headers (e.g., Cloudflare, X-Forwarded-For)
    const cfReq = { headers: { 'cf-connecting-ip': '8.8.8.8' }, socket: { remoteAddress: '127.0.0.1' } };
    const cfPublic = iptrackService.resolvePublicIp(cfReq);
    record('Reverse proxy header (CF-Connecting-IP) resolves real public IP',
      cfPublic === '8.8.8.8' && iptrackService.isPublicIp(cfPublic)
    );

    const xffReq = { headers: { 'x-forwarded-for': '10.0.0.1, 1.1.1.1, 127.0.0.1' } };
    const xffPublic = iptrackService.resolvePublicIp(xffReq);
    record('X-Forwarded-For chains correctly isolate first public IP, ignoring private hops',
      xffPublic === '1.1.1.1'
    );
  }

  // -------------------------------------------------------------
  // TEST 14: User-Agent Parsing (OS, Versions, Device Models)
  // -------------------------------------------------------------
  {
    // Android with Samsung model
    const andUa = 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007) AppleWebKit/537.36 Chrome/124.0.6367.82 Mobile Safari/537.36';
    const andParsed = iptrackService.parseUserAgent(andUa);
    record('User-Agent parser extracts Android OS version, Samsung model, and Chrome version',
      andParsed.os === 'Android' &&
      andParsed.osVersion === '14' &&
      andParsed.browser === 'Google Chrome' &&
      andParsed.browserVersion === '124.0.6367.82' &&
      andParsed.deviceModel.includes('Samsung SM-S918B') &&
      andParsed.deviceType === 'Mobile'
    );

    // iPhone with iOS version
    const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 Version/17.4.1 Mobile/15E148 Safari/604.1';
    const iosParsed = iptrackService.parseUserAgent(iosUa);
    record('User-Agent parser extracts iOS version, Apple iPhone model, and Safari version',
      iosParsed.os === 'iOS' &&
      iosParsed.osVersion === '17.4.1' &&
      iosParsed.browser === 'Apple Safari' &&
      iosParsed.browserVersion === '17.4.1' &&
      iosParsed.deviceModel === 'Apple iPhone' &&
      iosParsed.deviceType === 'Mobile'
    );

    // Windows Desktop with Microsoft Edge
    const winUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36 Edg/124.0.2478.80';
    const winParsed = iptrackService.parseUserAgent(winUa);
    record('User-Agent parser extracts Windows 10/11, PC / Desktop, and Edge version',
      winParsed.os === 'Windows' &&
      winParsed.osVersion === '10/11' &&
      winParsed.browser === 'Microsoft Edge' &&
      winParsed.browserVersion === '124.0.2478.80' &&
      winParsed.deviceType === 'Desktop'
    );
  }

  // -------------------------------------------------------------
  // TEST 15: Geolocation Lookup on Public IP
  // -------------------------------------------------------------
  {
    const geo = await iptrackService.lookupGeo('8.8.8.8');
    record('Geolocation lookup resolves real country, region, city, ISP, and ASN',
      geo.country === 'United States' &&
      Boolean(geo.region) &&
      Boolean(geo.city) &&
      geo.isp.toLowerCase().includes('google') &&
      geo.asn.startsWith('AS')
    );
  }

  // -------------------------------------------------------------
  // TEST 16: WhatsApp Report Card Format
  // -------------------------------------------------------------
  {
    const mockVisit = {
      timestamp: Date.now(),
      visitTimestamp: 'Thu, 12 Nov 2026, 08:30:00 PM (PKT)',
      publicIp: '8.8.8.8',
      country: 'United States',
      countryCode: 'US',
      region: 'Virginia',
      city: 'Ashburn',
      isp: 'Google LLC',
      org: 'Google Public DNS',
      asn: 'AS15169',
      browser: 'Google Chrome',
      browserVersion: '124.0.6367.82',
      os: 'Android',
      osVersion: '14',
      deviceType: 'Mobile',
      deviceModel: 'Samsung SM-S918B',
      destinationUrl: 'https://github.com/'
    };

    const mockLink = { id: 'TRKTEST1', destinationUrl: 'https://github.com/', ownerNumber: '923447363056' };
    const card = await iptrackService.sendWhatsAppReport(mockVisit, mockLink);

    record('WhatsApp report matches exact KHAN MD format with all 16 required fields',
      card.includes('KHAN MD — IPTRACK') &&
      card.includes('Tracking ID:* TRKTEST1') &&
      card.includes('Destination:* https://github.com/') &&
      card.includes('Public IP:* 8.8.8.8') &&
      card.includes('Country:* United States (US)') &&
      card.includes('Region:* Virginia') &&
      card.includes('City:* Ashburn') &&
      card.includes('ISP:* Google LLC') &&
      card.includes('Organization:* Google Public DNS') &&
      card.includes('ASN:* AS15169') &&
      card.includes('Browser:* Google Chrome') &&
      card.includes('Browser Version:* 124.0.6367.82') &&
      card.includes('Operating System:* Android') &&
      card.includes('OS Version:* 14') &&
      card.includes('Device Type:* Mobile') &&
      card.includes('Device Model:* Samsung SM-S918B') &&
      card.includes('Visit Timestamp:*') &&
      card.includes('> Developer: MOAZZAM')
    );
  }

  // -------------------------------------------------------------
  // TEST 17: .iptrack stats <ID> Command
  // -------------------------------------------------------------
  {
    const replyStats = await dispatchCommand(`.iptrack stats ${generatedId1}`, true);
    record('.iptrack stats displays visitor logs and view counters',
      replyStats.includes('IPTRACK STATS') &&
      replyStats.includes(generatedId1) &&
      replyStats.includes('Total Page Views:*')
    );
  }

  // -------------------------------------------------------------
  // TEST 18: .iptrack delete <ID> Command
  // -------------------------------------------------------------
  {
    const replyDel = await dispatchCommand(`.iptrack delete ${generatedId2}`, true);
    const linkAfter = db.getIptrack(generatedId2);

    record('.iptrack delete purges tracking link from database',
      replyDel.includes('IPTRACK DELETED') &&
      linkAfter === null
    );
  }

  // Close test server
  server.close();

  // Restore initial mode
  modeService.setMode(initialMode);

  // Cleanup test link from DB
  db.deleteIptrack(generatedId1);

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed/total)*100)}%)`);
  console.log('================================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
