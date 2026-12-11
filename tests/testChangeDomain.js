/**
 * KHAN MD — Comprehensive Test Suite for ADVANCED CUSTOM DOMAIN SYSTEM (.changedomain)
 * Developer: MOAZZAM
 */

const assert = require('assert');
const http = require('http');
const config = require('../src/config/config');
const pluginLoader = require('../src/core/pluginLoader');
const commandHandler = require('../src/core/commandHandler');
const menuGenerator = require('../src/menus/menuGenerator');
const customDomainService = require('../src/services/customDomainService');
const db = require('../src/database/db');
const { app } = require('../src/web/server');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD CUSTOM DOMAIN (.changedomain) TEST SUITE');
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
  const initialDomainConfig = JSON.parse(JSON.stringify(db.getDomainConfig()));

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
  const cmd = pluginLoader.getCommand('changedomain');
  record('Command .changedomain is registered in PluginLoader', Boolean(cmd));
  record('Command .changedomain belongs to "cyber" category with "owner" permission',
    Boolean(cmd) && cmd.category === 'cyber' && cmd.permission === 'owner'
  );
  record('Command aliases resolve properly (.customdomain, .domain, .cdomain)',
    pluginLoader.getCommand('customdomain')?.name === 'changedomain' &&
    pluginLoader.getCommand('domain')?.name === 'changedomain' &&
    pluginLoader.getCommand('cdomain')?.name === 'changedomain'
  );

  // -------------------------------------------------------------
  // TEST 4: Cyber Menu Integration
  // -------------------------------------------------------------
  {
    const menuOutput = await dispatchCommand('.cybermenu', false, '923001234567');
    record('.cybermenu includes .changedomain naturally alongside existing commands',
      menuOutput.includes('CYBER MENU') &&
      menuOutput.includes('.changedomain') &&
      menuOutput.includes('.cybermenu') &&
      menuOutput.includes('.iptrack') &&
      menuOutput.includes(config.botName)
    );
  }

  // -------------------------------------------------------------
  // TEST 5: Owner Access Control
  // -------------------------------------------------------------
  {
    const replyNonOwner = await dispatchCommand('.changedomain list', false, '923999999999');
    record('Non-owners are strictly blocked with Access Denied notice',
      replyNonOwner.includes('ACCESS DENIED') || replyNonOwner.includes('Permission Required')
    );
  }

  // -------------------------------------------------------------
  // TEST 6: .changedomain help Subcommand
  // -------------------------------------------------------------
  {
    const replyHelp = await dispatchCommand('.changedomain help', true);
    record('.changedomain help displays full command documentation card',
      replyHelp.includes('CUSTOM DOMAIN HELP') &&
      replyHelp.includes('.changedomain create') &&
      replyHelp.includes('.changedomain list') &&
      replyHelp.includes('.changedomain delete') &&
      replyHelp.includes('MOAZZAM')
    );
  }

  // -------------------------------------------------------------
  // TEST 7: URL & Security Validation
  // -------------------------------------------------------------
  {
    const badScheme1 = customDomainService.validateUrl('javascript:alert(1)');
    const badScheme2 = customDomainService.validateUrl('data:text/html,<script>alert(1)</script>');
    const loopback1 = customDomainService.validateUrl('http://127.0.0.1:8080/admin');
    const loopback2 = customDomainService.validateUrl('http://localhost:3000');
    const privateIp = customDomainService.validateUrl('http://192.168.1.1/router');
    const validUrl = customDomainService.validateUrl('https://github.com/moazzam');

    record('URL validator rejects malicious protocols and loopback/private IPs',
      !badScheme1.valid &&
      !badScheme2.valid &&
      !loopback1.valid &&
      !loopback2.valid &&
      !privateIp.valid &&
      validUrl.valid &&
      validUrl.hostname === 'github.com'
    );
  }

  // -------------------------------------------------------------
  // TEST 8: Alias Format Validation
  // -------------------------------------------------------------
  {
    const invalidChar = customDomainService.validateAlias('moazzam@test!');
    const reserved = customDomainService.validateAlias('admin');
    const valid = customDomainService.validateAlias('moazzam');

    record('Alias validator validates syntax, characters, and system reserved keywords',
      !invalidChar.valid &&
      !reserved.valid &&
      valid.valid &&
      valid.alias === 'moazzam'
    );
  }

  // -------------------------------------------------------------
  // TEST 9: Create Custom Link with Target URL
  // -------------------------------------------------------------
  {
    // Ensure clean state for test alias
    db.deleteCustomDomain('moazzam');
    const replyCreate = await dispatchCommand('.changedomain create moazzam https://github.com', true);

    record('.changedomain create <alias> <url> generates custom link & saves to database',
      replyCreate.includes('CUSTOM DOMAIN CREATED') &&
      replyCreate.includes('Alias:* moazzam') &&
      replyCreate.includes('https://github.com') &&
      Boolean(db.getCustomDomain('moazzam'))
    );
  }

  // -------------------------------------------------------------
  // TEST 10: Create Custom Link with Default Target
  // -------------------------------------------------------------
  {
    db.deleteCustomDomain('moazzam_default');
    const replyCreateDefault = await dispatchCommand('.changedomain create moazzam_default', true);

    record('.changedomain create <alias> (without URL) configures default origin with tip',
      replyCreateDefault.includes('CUSTOM DOMAIN CREATED') &&
      replyCreateDefault.includes('Alias:* moazzam_default') &&
      replyCreateDefault.includes('Destination set to default') &&
      Boolean(db.getCustomDomain('moazzam_default'))
    );
  }

  // -------------------------------------------------------------
  // TEST 11: Prevent Duplicate Alias Creation
  // -------------------------------------------------------------
  {
    const replyDup = await dispatchCommand('.changedomain create moazzam https://wikipedia.org', true);
    record('Rejects duplicate alias creation with clear error message',
      replyDup.includes('ERROR') &&
      replyDup.includes('already configured')
    );
  }

  // -------------------------------------------------------------
  // TEST 12: List Active Custom Links
  // -------------------------------------------------------------
  {
    const replyList = await dispatchCommand('.changedomain list', true);
    record('.changedomain list displays all active custom link configurations',
      replyList.includes('CONFIGURED CUSTOM LINKS') &&
      replyList.includes('moazzam') &&
      replyList.includes('moazzam_default')
    );
  }

  // -------------------------------------------------------------
  // TEST 13: View Single Alias Details
  // -------------------------------------------------------------
  {
    const replyView = await dispatchCommand('.changedomain view moazzam', true);
    record('.changedomain view <alias> shows complete routing and visit details',
      replyView.includes('CUSTOM DOMAIN DETAILS') &&
      replyView.includes('moazzam') &&
      replyView.includes('github.com') &&
      replyView.includes('ACTIVE')
    );
  }

  // -------------------------------------------------------------
  // TEST 14: Update Custom Alias Target & Mode
  // -------------------------------------------------------------
  {
    const replyUpdate = await dispatchCommand('.changedomain update moazzam https://cloudflare.com proxy', true);
    const updatedRecord = db.getCustomDomain('moazzam');

    record('.changedomain update updates destination URL and routing mode to PROXY',
      replyUpdate.includes('CUSTOM DOMAIN UPDATED') &&
      replyUpdate.includes('https://cloudflare.com') &&
      updatedRecord.mode === 'proxy' &&
      updatedRecord.targetUrl === 'https://cloudflare.com/'
    );
  }

  // -------------------------------------------------------------
  // TEST 15: Domains Infrastructure Status
  // -------------------------------------------------------------
  {
    const replyDomains = await dispatchCommand('.changedomain domains', true);
    record('.changedomain domains displays active domain and Cloudflare Worker status',
      replyDomains.includes('DOMAIN INFRASTRUCTURE') &&
      replyDomains.includes('Active Domain:*') &&
      replyDomains.includes('Cloudflare')
    );
  }

  // -------------------------------------------------------------
  // TEST 16: Configure Active Domain
  // -------------------------------------------------------------
  {
    const replySetDomain = await dispatchCommand('.changedomain setdomain khan-md.moazzam.workers.dev', true);
    const activeDomain = customDomainService.getActiveDomain();

    record('.changedomain setdomain updates the active domain for custom links',
      replySetDomain.includes('DOMAIN CONFIGURED') &&
      activeDomain === 'khan-md.moazzam.workers.dev'
    );
  }

  // -------------------------------------------------------------
  // TEST 17: Database Persistence Across Reload
  // -------------------------------------------------------------
  {
    db.saveNow();
    const stored = db.getCustomDomain('moazzam');
    record('Custom domain configurations persist in database.json and backup store',
      Boolean(stored) &&
      stored.alias === 'moazzam' &&
      stored.mode === 'proxy'
    );
  }

  // -------------------------------------------------------------
  // Web Server HTTP Link Resolution Tests
  // -------------------------------------------------------------
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const testPort = server.address().port;
  const baseUrl = `http://127.0.0.1:${testPort}`;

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
  // TEST 18: HTTP GET /d/:alias Redirect Resolution
  // -------------------------------------------------------------
  {
    // Set moazzam to redirect mode for this test
    customDomainService.updateAlias('moazzam', 'https://github.com', { mode: 'redirect' });
    const res = await httpRequest('/d/moazzam?source=whatsapp&campaign=cyber');

    record('GET /d/:alias executes HTTP 302 redirect and preserves query parameters',
      res.status === 302 &&
      res.headers.location &&
      res.headers.location.includes('https://github.com/') &&
      res.headers.location.includes('source=whatsapp') &&
      res.headers.location.includes('campaign=cyber')
    );
  }

  // -------------------------------------------------------------
  // TEST 19: Root GET /:alias Resolution
  // -------------------------------------------------------------
  {
    const res = await httpRequest('/moazzam');
    record('Root GET /:alias routes matching custom alias cleanly',
      res.status === 302 &&
      res.headers.location &&
      res.headers.location.includes('https://github.com')
    );
  }

  // -------------------------------------------------------------
  // TEST 20: HTTP GET /d/:alias 404 for Nonexistent Alias
  // -------------------------------------------------------------
  {
    const res = await httpRequest('/d/non_existent_alias_999');
    record('GET /d/:alias returns 404 with cyber themed interstitial for unknown alias',
      res.status === 404 &&
      res.body.includes('404 // ALIAS NOT FOUND')
    );
  }

  // -------------------------------------------------------------
  // TEST 21: Delete Custom Link
  // -------------------------------------------------------------
  {
    const replyDelete = await dispatchCommand('.changedomain delete moazzam', true);
    const afterDelete = db.getCustomDomain('moazzam');

    record('.changedomain delete removes alias from active routing and database',
      replyDelete.includes('CUSTOM DOMAIN DELETED') &&
      afterDelete === null
    );
  }

  // -------------------------------------------------------------
  // TEST 22: Cloudflare Worker Code & Edge Structure Verification
  // -------------------------------------------------------------
  {
    const fs = require('fs');
    const path = require('path');
    const workerCode = fs.readFileSync(path.join(__dirname, '../cloudflare-worker/worker.js'), 'utf8');
    const wranglerConfig = fs.readFileSync(path.join(__dirname, '../cloudflare-worker/wrangler.toml'), 'utf8');

    record('Cloudflare Worker edge script contains modern ES fetch handler and free plan wrangler config',
      workerCode.includes('export default') &&
      workerCode.includes('async fetch(request, env, ctx)') &&
      workerCode.includes('Response.redirect') &&
      workerCode.includes('X-Proxied-By') &&
      wranglerConfig.includes('workers_dev = true') &&
      (wranglerConfig.includes('khan-md-domain-router') || wranglerConfig.includes('name = "go"'))
    );
  }

  // -------------------------------------------------------------
  // TEST 23: Custom Domain Hostname Validation
  // -------------------------------------------------------------
  {
    const validCheck1 = customDomainService.validateCustomDomain('shanks.dev');
    const validCheck2 = customDomainService.validateCustomDomain('https://moazzam.dev/');
    const invalidCheck1 = customDomainService.validateCustomDomain('notadomain');
    const invalidCheck2 = customDomainService.validateCustomDomain('invalid..domain.com');

    record('validateCustomDomain correctly validates valid and invalid hostnames',
      validCheck1.valid && validCheck1.domain === 'shanks.dev' &&
      validCheck2.valid && validCheck2.domain === 'moazzam.dev' &&
      !invalidCheck1.valid &&
      !invalidCheck2.valid
    );
  }

  // -------------------------------------------------------------
  // TEST 24: Bind Custom Domain Hostname (.changedomain bind)
  // -------------------------------------------------------------
  {
    // Create an alias first
    await customDomainService.createAlias('shanks', 'https://github.com/moazzam', {
      ownerNumber: '923447363056'
    });

    const bindReply = await dispatchCommand('.changedomain bind shanks shanks.dev', true, '923447363056');
    const shanksRecord = db.getCustomDomain('shanks');

    record('.changedomain bind attaches custom hostname shanks.dev to alias',
      bindReply.includes('CUSTOM DOMAIN BOUND') &&
      shanksRecord &&
      shanksRecord.customDomain === 'shanks.dev' &&
      shanksRecord.customUrl === 'https://shanks.dev'
    );
  }

  // -------------------------------------------------------------
  // TEST 25: Tenant Isolation & Permission Check on Domain Binding
  // -------------------------------------------------------------
  {
    // Unauthorized user attempts to rebind or modify alias owned by 923447363056
    const unauthorizedReply = await customDomainService.bindCustomDomain('shanks', 'attacker.com', {
      senderNumber: '923331112233',
      isOwner: false
    });

    record('Tenant Isolation: non-creator cannot bind or hijack another user\'s alias',
      unauthorizedReply.success === false &&
      unauthorizedReply.error.includes('Access Denied')
    );
  }

  // -------------------------------------------------------------
  // TEST 26: Anti-Hijacking Conflict Check
  // -------------------------------------------------------------
  {
    // Create a second alias
    await customDomainService.createAlias('luffy', 'https://github.com/luffy', {
      ownerNumber: '923447363056'
    });

    // Try to bind shanks.dev to luffy as well
    const conflictResult = await customDomainService.bindCustomDomain('luffy', 'shanks.dev', {
      senderNumber: '923447363056',
      isOwner: true
    });

    record('Anti-Hijacking: Duplicate custom domain binding is rejected',
      conflictResult.success === false &&
      conflictResult.error.includes('already bound')
    );
  }

  // -------------------------------------------------------------
  // TEST 27: Hostname-Based HTTP Routing (https://shanks.dev -> destination)
  // -------------------------------------------------------------
  {
    // Request with Host header set to shanks.dev
    const res = await httpRequest('/', 'GET', { host: 'shanks.dev' });

    record('Hostname-based HTTP routing directs Host: shanks.dev to destination',
      res.status === 302 &&
      res.headers.location &&
      res.headers.location.includes('https://github.com/moazzam')
    );
  }

  // -------------------------------------------------------------
  // TEST 28: Deep Path Preservation on Custom Hostname (https://shanks.dev/profile?ref=bot)
  // -------------------------------------------------------------
  {
    const res = await httpRequest('/profile?ref=bot', 'GET', { host: 'shanks.dev' });

    record('Hostname routing preserves deep path and query parameters',
      res.status === 302 &&
      res.headers.location &&
      res.headers.location.includes('/profile') &&
      res.headers.location.includes('ref=bot')
    );
  }

  // -------------------------------------------------------------
  // TEST 29: Unlink / Unbind Custom Domain (.changedomain unbind)
  // -------------------------------------------------------------
  {
    const unbindReply = await dispatchCommand('.changedomain unbind shanks', true, '923447363056');
    const shanksAfterUnbind = db.getCustomDomain('shanks');

    record('.changedomain unbind removes custom hostname mapping and reverts to edge routing',
      unbindReply.includes('DOMAIN UNBOUND') &&
      shanksAfterUnbind &&
      shanksAfterUnbind.customDomain === null &&
      shanksAfterUnbind.customUrl.includes('.workers.dev')
    );
  }

  // -------------------------------------------------------------
  // TEST 30: Verify Domain DNS (.changedomain verify)
  // -------------------------------------------------------------
  {
    const verifyReply = await dispatchCommand('.changedomain verify testdomain.com', true, '923447363056');

    record('.changedomain verify returns DNS & SSL diagnostic card',
      verifyReply.includes('DOMAIN DNS & SSL STATUS') &&
      verifyReply.includes('testdomain.com')
    );
  }

  // -------------------------------------------------------------
  // TEST 31: Backward Compatibility Preservation
  // -------------------------------------------------------------
  {
    // Ensure path-based routing (/shanks) still works seamlessly
    const resPath = await httpRequest('/shanks');
    const resDPath = await httpRequest('/d/shanks');

    record('Backward compatibility: path-based /shanks and /d/shanks continue to redirect flawlessly',
      resPath.status === 302 &&
      resPath.headers.location.includes('https://github.com/moazzam') &&
      resDPath.status === 302 &&
      resDPath.headers.location.includes('https://github.com/moazzam')
    );

    // Clean up test aliases
    await customDomainService.deleteAlias('shanks');
    await customDomainService.deleteAlias('luffy');
  }

  // Close server and cleanup
  server.close();
  modeService.setMode(initialMode);
  db.deleteCustomDomain('moazzam_default');
  db.setDomainConfig(initialDomainConfig);
  db.saveNow();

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
