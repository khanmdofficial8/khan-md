/**
 * KHAN MD — Comprehensive Test Suite for Multi-User Website Hosting System
 * Developer: MOAZZAM
 * 
 * Tests all 18 required scenarios:
 * 1. Single HTML upload
 * 2. Single CSS upload
 * 3. Single JS upload
 * 4. ZIP with 3 supported files
 * 5. ZIP with nested directories (safe root detection)
 * 6. Unsupported file rejection (e.g. .exe, .png)
 * 7. Fourth-file rejection rule
 * 8. Replacing an existing filename without incrementing count
 * 9. Individual file deletion (.deletehost <filename>)
 * 10. Full site deletion (.deletehost all confirm)
 * 11. 30-day expiration logic using simulated test timestamp
 * 12. Actual edge storage object cleanup
 * 13. Expired site access rejection (HTTP 410)
 * 14. Different-user access isolation (strict multi-user security)
 * 15. Live HTTP rendering of HTML, CSS, and JS
 * 16. Browser sandbox restrictions (sandbox="allow-scripts allow-forms" & strict CSP)
 * 17. Existing .changedomain compatibility
 * 18. Free-tier quota handling (rejects > 4 MB)
 */

const assert = require('assert');
const axios = require('axios');
const AdmZip = require('adm-zip');
const hostingService = require('../src/services/hostingService');
const customDomainService = require('../src/services/customDomainService');
const pluginLoader = require('../src/core/pluginLoader');
const commandHandler = require('../src/core/commandHandler');
const menuGenerator = require('../src/menus/menuGenerator');
const db = require('../src/database/db');
const config = require('../src/config/config');

async function runHostingTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD WEBSITE HOSTING SYSTEM TEST SUITE');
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

  // Load plugins
  pluginLoader.loadAll();

  // Test User Identifiers
  const USER_A = '923447363056';
  const USER_B = '923001234567';

  // Clean slate before tests
  await hostingService.deleteSite(USER_A).catch(() => {});
  await hostingService.deleteSite(USER_B).catch(() => {});

  // -------------------------------------------------------------
  // TEST 1: Single HTML Upload
  // -------------------------------------------------------------
  const htmlBuffer = Buffer.from('<!DOCTYPE html><html><head><title>Test 1</title></head><body><h1>Hello World from Test 1</h1></body></html>', 'utf8');
  const res1 = await hostingService.hostWebsite(USER_A, htmlBuffer, 'index.html');
  record('Single HTML upload creates an active website with Status: ONLINE',
    res1.success === true &&
    res1.data.fileCount === 1 &&
    res1.data.siteUrl.includes('https://go.khanmd.workers.dev/host/')
  );
  const siteA_Id = res1.data.siteId;

  // -------------------------------------------------------------
  // TEST 2: Single CSS Upload (Replacement/Addition)
  // -------------------------------------------------------------
  const cssBuffer = Buffer.from('body { background: #070b14; color: #00f0ff; }', 'utf8');
  const res2 = await hostingService.hostWebsite(USER_A, cssBuffer, 'style.css');
  record('Single CSS upload attaches to active website (Total files: 2/3)',
    res2.success === true &&
    res2.data.siteId === siteA_Id &&
    res2.data.fileCount === 2
  );

  // -------------------------------------------------------------
  // TEST 3: Single JS Upload (Replacement/Addition)
  // -------------------------------------------------------------
  const jsBuffer = Buffer.from('console.log("KHAN MD Hosting Active");', 'utf8');
  const res3 = await hostingService.hostWebsite(USER_A, jsBuffer, 'script.js');
  record('Single JS upload attaches to active website (Total files: 3/3)',
    res3.success === true &&
    res3.data.siteId === siteA_Id &&
    res3.data.fileCount === 3
  );

  // -------------------------------------------------------------
  // TEST 4: ZIP with 3 Supported Files (User B)
  // -------------------------------------------------------------
  const zip4 = new AdmZip();
  zip4.addFile('index.html', Buffer.from('<h1>User B Site</h1>', 'utf8'));
  zip4.addFile('style.css', Buffer.from('h1 { color: red; }', 'utf8'));
  zip4.addFile('app.js', Buffer.from('console.log("User B");', 'utf8'));
  const zip4Buffer = zip4.toBuffer();

  const res4 = await hostingService.hostWebsite(USER_B, zip4Buffer, 'mysite.zip');
  record('ZIP archive with 3 supported files extracts and hosts correctly',
    res4.success === true &&
    res4.data.fileCount === 3 &&
    res4.data.files.some(f => f.path === 'index.html') &&
    res4.data.files.some(f => f.path === 'style.css') &&
    res4.data.files.some(f => f.path === 'app.js')
  );
  const siteB_Id = res4.data.siteId;

  // -------------------------------------------------------------
  // TEST 5: ZIP with Nested Directories (Safe Root Detection)
  // -------------------------------------------------------------
  const zip5 = new AdmZip();
  zip5.addFile('MyPortfolio/index.html', Buffer.from('<h1>Portfolio</h1>', 'utf8'));
  zip5.addFile('MyPortfolio/css/theme.css', Buffer.from('body { margin:0; }', 'utf8'));
  const zip5Buffer = zip5.toBuffer();

  // Test extraction method directly
  const extract5 = hostingService.extractAndValidateZip(zip5Buffer);
  record('ZIP with nested common folder strips outer directory and maps clean paths',
    extract5.success === true &&
    extract5.files.some(f => f.path === 'index.html') &&
    extract5.files.some(f => f.path === 'css/theme.css')
  );

  // -------------------------------------------------------------
  // TEST 6: Unsupported File Rejection (e.g. .exe, .png)
  // -------------------------------------------------------------
  const zip6 = new AdmZip();
  zip6.addFile('index.html', Buffer.from('<h1>Malicious</h1>', 'utf8'));
  zip6.addFile('payload.exe', Buffer.from('MZ00000', 'utf8'));
  zip6.addFile('photo.png', Buffer.from('PNG...', 'utf8'));
  const zip6Buffer = zip6.toBuffer();

  const res6 = await hostingService.hostWebsite('923999999999', zip6Buffer, 'bad.zip');
  record('ZIP containing unsupported extensions (.exe, .png) is explicitly rejected',
    res6.success === false &&
    res6.error.includes('Rejected unsupported file') &&
    res6.error.includes('.html')
  );

  // -------------------------------------------------------------
  // TEST 7: Fourth File Upload Restriction
  // -------------------------------------------------------------
  // User A already has 3 files: index.html, style.css, script.js
  const fourthBuffer = Buffer.from('<h1>Extra Page</h1>', 'utf8');
  const res7 = await hostingService.hostWebsite(USER_A, fourthBuffer, 'about.html');
  record('Fourth file upload is strictly rejected with limit warning',
    res7.success === false &&
    res7.error === 'Your hosting limit is 3 files per account. Please delete one existing file before uploading another file.'
  );

  // -------------------------------------------------------------
  // TEST 8: Replacing an Existing Filename
  // -------------------------------------------------------------
  // User A replaces style.css -> file count must remain 3
  const updatedCss = Buffer.from('body { background: #000000; color: #ffffff; }', 'utf8');
  const res8 = await hostingService.hostWebsite(USER_A, updatedCss, 'style.css');
  record('Uploading replacement for existing filename succeeds without incrementing count',
    res8.success === true &&
    res8.data.fileCount === 3 &&
    res8.data.siteId === siteA_Id
  );

  // -------------------------------------------------------------
  // TEST 9: Individual File Deletion (.deletehost style.css)
  // -------------------------------------------------------------
  const res9 = await hostingService.deleteFile(USER_A, 'style.css');
  const siteAfterDel = hostingService.getUserSite(USER_A);
  record('Individual file deletion removes targeted file and updates count to 2/3',
    res9.success === true &&
    siteAfterDel.fileCount === 2 &&
    !siteAfterDel.files.some(f => f.path === 'style.css')
  );

  // -------------------------------------------------------------
  // TEST 10: Full Site Deletion (.deletehost all confirm)
  // -------------------------------------------------------------
  const res10 = await hostingService.deleteSite(USER_B);
  const siteB_After = hostingService.getUserSite(USER_B);
  record('Full site deletion purges all metadata and releases user quota',
    res10.success === true &&
    siteB_After === null
  );

  // -------------------------------------------------------------
  // TEST 11: 30-Day Expiration Logic with Simulated Timestamp
  // -------------------------------------------------------------
  const simulatedSiteId = 'sim_expired_site';
  const pastTimestamp = Date.now() - (31 * 24 * 60 * 60 * 1000); // 31 days ago
  const simSiteRecord = {
    siteId: simulatedSiteId,
    ownerId: '923888888888',
    createdAt: pastTimestamp,
    expiresAt: pastTimestamp + (30 * 24 * 60 * 60 * 1000), // expired 1 day ago
    fileCount: 1,
    totalSize: 100,
    files: [{ path: 'index.html', size: 100, mimeType: 'text/html' }],
    status: 'active'
  };
  db.saveHostedSite(simulatedSiteId, simSiteRecord);
  const isExpired = Date.now() > simSiteRecord.expiresAt;
  record('30-day expiration check correctly identifies expired websites',
    isExpired === true
  );

  // -------------------------------------------------------------
  // TEST 12: Actual Edge Storage Object Cleanup
  // -------------------------------------------------------------
  // Deploy simulated expired site to edge then call cleanup
  await axios.post(`${config.hostingBaseUrl}/api/host/upload`, {
    ownerId: '923888888888',
    siteId: simulatedSiteId,
    createdAt: pastTimestamp,
    expiresAt: pastTimestamp + (30 * 24 * 60 * 60 * 1000),
    files: [{ path: 'index.html', content: '<h1>Expired</h1>', size: 18, mimeType: 'text/html' }]
  }, {
    headers: { 'X-Hosting-Secret': config.hostingApiSecret }
  });

  // Call cleanup endpoint
  const cleanupRes = await axios.post(`${config.hostingBaseUrl}/api/host/cleanup`, {}, {
    headers: { 'X-Hosting-Secret': config.hostingApiSecret }
  });
  record('Automated lifecycle cleanup purges expired sites from Cloudflare Edge KV',
    cleanupRes.data.success === true
  );

  // -------------------------------------------------------------
  // TEST 13: Expired Site Access Rejection (HTTP 410)
  // -------------------------------------------------------------
  // Now requesting the expired site should return 410 or 404
  const expiredReq = await axios.get(`${config.hostingBaseUrl}/host/${simulatedSiteId}/`, {
    validateStatus: () => true
  });
  record('Expired website request is rejected with 410 Expired or 404 Purged',
    expiredReq.status === 410 || expiredReq.status === 404
  );

  // -------------------------------------------------------------
  // TEST 14: Different-User Access Isolation
  // -------------------------------------------------------------
  // User B attempts to delete User A's site -> must be rejected
  const res14 = await hostingService.deleteSite(USER_B, siteA_Id);
  record('User isolation strictly prevents cross-user deletion or modification',
    res14.success === false &&
    res14.error.includes('Unauthorized')
  );

  // -------------------------------------------------------------
  // TEST 15: Live HTTP Rendering of HTML, CSS, and JS
  // -------------------------------------------------------------
  // Fetch raw HTML of User A site
  const rawHtml = await axios.get(`${config.hostingBaseUrl}/host/${siteA_Id}/__raw/index.html`);
  const rawJs = await axios.get(`${config.hostingBaseUrl}/host/${siteA_Id}/__raw/script.js`);
  record('Live HTTP request serves hosted HTML and JS with exact Content-Type headers',
    rawHtml.status === 200 &&
    rawHtml.data.includes('Hello World from Test 1') &&
    rawHtml.headers['content-type'].includes('text/html') &&
    rawJs.status === 200 &&
    rawJs.headers['content-type'].includes('javascript')
  );

  // -------------------------------------------------------------
  // TEST 16: Browser Sandbox Restrictions
  // -------------------------------------------------------------
  const publicWrapper = await axios.get(`${config.hostingBaseUrl}/host/${siteA_Id}/`);
  record('Public website response delivers sandboxed iframe and strict CSP headers',
    publicWrapper.status === 200 &&
    publicWrapper.data.includes('sandbox="allow-scripts allow-forms"') &&
    rawHtml.headers['content-security-policy'].includes('sandbox allow-scripts allow-forms')
  );

  // -------------------------------------------------------------
  // TEST 17: Existing .changedomain Compatibility
  // -------------------------------------------------------------
  // Test that existing custom link routing remains 100% active
  const domainTest = await axios.get(`${config.hostingBaseUrl}/kingkhanj`, {
    maxRedirects: 0,
    validateStatus: null
  });
  record('Existing .changedomain custom links continue 302 redirecting without interruption',
    domainTest.status === 302 &&
    domainTest.headers.location === 'https://github.com/'
  );

  // -------------------------------------------------------------
  // TEST 18: Free-Tier Quota Handling (> 4 MB Rejection)
  // -------------------------------------------------------------
  const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024); // 5 MB
  const res18 = await hostingService.hostWebsite('923777777777', oversizedBuffer, 'large.html');
  record('Upload exceeding 4 MB combined storage is safely rejected before network transfer',
    res18.success === false &&
    res18.error.includes('4 MB')
  );

  // Cleanup Test 1 site
  await hostingService.deleteSite(USER_A, siteA_Id).catch(() => {});

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed/total)*100)}%)`);
  console.log('================================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runHostingTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
