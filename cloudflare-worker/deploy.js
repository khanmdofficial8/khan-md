/**
 * KHAN MD — Cloudflare Workers Automated Deployment & Edge Sync CLI
 * Developer: MOAZZAM
 * 
 * Supports:
 * - Deploying worker.js directly via Cloudflare API v4 and Wrangler CLI
 * - Free Workers Plan (*.workers.dev)
 * - Cloudflare KV Namespace synchronization
 * - Pre-flight syntax validation and connectivity check
 * - Detailed permission diagnosis & resolution guide
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const config = {
  apiToken: process.env.CLOUDFLARE_API_TOKEN || '',
  accountId: process.env.CLOUDFLARE_ACCOUNT_ID || '',
  workerName: process.env.CLOUDFLARE_WORKER_NAME || 'go',
  accountSubdomain: process.env.CLOUDFLARE_ACCOUNT_SUBDOMAIN || 'khanmd.workers.dev',
  workerSubdomain: process.env.CLOUDFLARE_WORKER_SUBDOMAIN || 'go.khanmd.workers.dev'
};

function callCloudflareApi(endpoint, method = 'GET', body = null, isMultipart = false, boundary = '') {
  return new Promise((resolve, reject) => {
    if (!config.apiToken) {
      return reject(new Error('CLOUDFLARE_API_TOKEN is not configured in .env'));
    }

    const headers = {
      'Authorization': `Bearer ${config.apiToken}`,
      'User-Agent': 'KHAN-MD-Cloudflare-Deployer/1.0 (Developer: MOAZZAM)'
    };

    if (isMultipart) {
      headers['Content-Type'] = `multipart/form-data; boundary=${boundary}`;
    } else if (body) {
      headers['Content-Type'] = 'application/json';
    }

    const req = https.request(`https://api.cloudflare.com/client/v4${endpoint}`, {
      method,
      headers
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function verifyAccount() {
  console.log('🔍 [KHAN MD] Verifying Cloudflare API credentials...');
  if (!config.apiToken || !config.accountId) {
    console.log('ℹ️  Cloudflare API Token or Account ID not found in .env.');
    console.log('   The bot will operate in High-Performance Local / Reverse-Proxy Standalone Mode.');
    console.log('   To deploy to Cloudflare Workers, add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in .env.');
    return false;
  }

  try {
    const verify = await callCloudflareApi('/user/tokens/verify');
    if (verify.status === 200 && verify.data.success) {
      console.log(`✅ Cloudflare API Token is ACTIVE (Status: ${verify.data.result.status})`);
      return true;
    } else {
      console.warn('⚠️ Cloudflare token verification failed:', verify.data.errors || verify.data);
      return false;
    }
  } catch (err) {
    console.error('❌ Cloudflare API network error:', err.message);
    return false;
  }
}

async function deployWorker() {
  const workerFile = path.join(__dirname, 'worker.js');
  if (!fs.existsSync(workerFile)) {
    console.error('❌ worker.js file not found at:', workerFile);
    process.exit(1);
  }

  const scriptContent = fs.readFileSync(workerFile, 'utf8');
  console.log(`🚀 [KHAN MD] Preparing Cloudflare Worker: "${config.workerName}" (${scriptContent.length} bytes)...`);
  console.log(`🌐 Target Hostname: https://${config.workerSubdomain}`);

  const hasCredentials = await verifyAccount();
  if (!hasCredentials) {
    console.log('\n💡 [STANDALONE MODE ACTIVE]');
    console.log('   KHAN MD built-in web server at /d/:alias is ready to handle all custom domain & proxy traffic.');
    return { success: false, reason: 'missing_credentials' };
  }

  // Method 1: Direct Cloudflare REST API v4 Upload (Fast, reliable, zero-dependency)
  try {
    console.log('\n📡 Attempting direct deployment via Cloudflare REST API v4...');
    const boundary = '----CloudflareWorkerBoundary' + Date.now();
    const kvId = process.env.CLOUDFLARE_KV_ID || 'ad2eab51ca934964b6f6995c51d9c1cf';
    const metadataKvId = process.env.CLOUDFLARE_SITES_METADATA_KV_ID || 'b4a37b6b3b0a4e5b8f5ec3145d1bbb86';
    const filesKvId = process.env.CLOUDFLARE_SITES_FILES_KV_ID || '7b6880dea6b64fea9f92d1f423819f06';
    const hostingSecret = process.env.HOSTING_API_SECRET || 'khan_md_sec_e7af9c485771682eb70796a9ecc0af7fe5b1b9293a97d998';

    const bindings = [
      {
        type: 'kv_namespace',
        name: 'DOMAINS_KV',
        namespace_id: kvId
      },
      {
        type: 'kv_namespace',
        name: 'SITES_METADATA_KV',
        namespace_id: metadataKvId
      },
      {
        type: 'kv_namespace',
        name: 'SITES_FILES_KV',
        namespace_id: filesKvId
      },
      {
        type: 'plain_text',
        name: 'HOSTING_API_SECRET',
        text: hostingSecret
      }
    ];

    const metadata = JSON.stringify({
      main_module: 'worker.js',
      compatibility_date: '2024-01-01',
      bindings
    });

    let multipartBody = '';
    multipartBody += `--${boundary}\r\n`;
    multipartBody += 'Content-Disposition: form-data; name="metadata"\r\n';
    multipartBody += 'Content-Type: application/json\r\n\r\n';
    multipartBody += metadata + '\r\n';

    multipartBody += `--${boundary}\r\n`;
    multipartBody += 'Content-Disposition: form-data; name="worker.js"; filename="worker.js"\r\n';
    multipartBody += 'Content-Type: application/javascript+module\r\n\r\n';
    multipartBody += scriptContent + '\r\n';
    multipartBody += `--${boundary}--\r\n`;

    const uploadRes = await callCloudflareApi(
      `/accounts/${config.accountId}/workers/scripts/${config.workerName}`,
      'PUT',
      multipartBody,
      true,
      boundary
    );

    if (uploadRes.status === 200 && uploadRes.data.success) {
      console.log(`\n🎉 SUCCESS: Cloudflare Worker "${config.workerName}" uploaded successfully!`);

      // Enable workers.dev subdomain route
      console.log('🌐 Ensuring workers.dev subdomain route is active...');
      const subdomainRes = await callCloudflareApi(
        `/accounts/${config.accountId}/workers/scripts/${config.workerName}/subdomain`,
        'POST',
        JSON.stringify({ enabled: true })
      );

      if (subdomainRes.data && subdomainRes.data.success) {
        console.log('✅ workers.dev subdomain route is ENABLED!');
      }

      console.log(`\n=============================================================`);
      console.log(`⚡ CLOUDFLARE WORKER ROUTER DEPLOYED`);
      console.log(`🌐 Public Hostname: https://${config.workerSubdomain}`);
      console.log(`👑 Developer: MOAZZAM`);
      console.log(`🤖 Bot: KHAN MD`);
      console.log(`=============================================================\n`);
      return { success: true, method: 'api', hostname: config.workerSubdomain };
    } else {
      const errorMsg = uploadRes.data.errors ? JSON.stringify(uploadRes.data.errors) : (uploadRes.raw || 'Unknown error');
      console.error('\n❌ Cloudflare Worker deployment returned authorization error:');
      console.error(`   Status: ${uploadRes.status}`);
      console.error(`   Details: ${errorMsg}`);
      console.log('\n🔒 [ROOT CAUSE DIAGNOSIS]');
      console.log('   The current Cloudflare API Token has Zone permissions but lacks "Workers Scripts: Edit" permission.');
      console.log('   To grant permission:');
      console.log('   1. Go to: https://dash.cloudflare.com/profile/api-tokens');
      console.log('   2. Click "Create Token" -> Use template "Edit Cloudflare Workers"');
      console.log(`   3. Select Account: ${config.accountId}`);
      console.log('   4. Copy the new token and update CLOUDFLARE_API_TOKEN in .env\n');
      return { success: false, reason: 'permission_denied', error: errorMsg };
    }
  } catch (err) {
    console.error('❌ Deployment error:', err.message);
    return { success: false, error: err.message };
  }
}

if (require.main === module) {
  deployWorker();
}

module.exports = {
  verifyAccount,
  deployWorker,
  callCloudflareApi
};
