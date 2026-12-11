/**
 * Test Cloudflare API access and deploy worker
 */
const https = require('https');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const token = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

function cfApi(apiPath, method, body, contentType) {
  return new Promise((resolve, reject) => {
    const headers = {
      'Authorization': 'Bearer ' + token
    };
    if (contentType) {
      headers['Content-Type'] = contentType;
    } else if (body && typeof body === 'string') {
      headers['Content-Type'] = 'application/json';
    }

    const opts = {
      hostname: 'api.cloudflare.com',
      path: '/client/v4' + apiPath,
      method: method || 'GET',
      headers: headers
    };

    const req = https.request(opts, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data.substring(0, 1000) });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  // 1. Verify token
  console.log('=== STEP 1: TOKEN VERIFICATION ===');
  const verify = await cfApi('/user/tokens/verify');
  console.log('Status:', verify.status, '| Success:', verify.body.success);
  if (verify.body.result) console.log('Token status:', verify.body.result.status);

  // 2. Check account info
  console.log('\n=== STEP 2: ACCOUNT INFO ===');
  const acct = await cfApi('/accounts/' + accountId);
  console.log('Status:', acct.status);
  if (acct.body.result) {
    console.log('Account Name:', acct.body.result.name);
    console.log('Account ID:', acct.body.result.id);
  }
  if (acct.body.errors && acct.body.errors.length) console.log('Errors:', JSON.stringify(acct.body.errors));

  // 3. List existing workers
  console.log('\n=== STEP 3: LIST WORKERS ===');
  const workers = await cfApi('/accounts/' + accountId + '/workers/scripts');
  console.log('Status:', workers.status, '| Success:', workers.body.success);
  if (workers.body.result && workers.body.result.length > 0) {
    workers.body.result.forEach(w => console.log('  Worker:', w.id, '| Modified:', w.modified_on));
  } else {
    console.log('  No workers found (empty list or no access)');
  }
  if (workers.body.errors && workers.body.errors.length) console.log('Errors:', JSON.stringify(workers.body.errors));

  // 4. Check subdomain
  console.log('\n=== STEP 4: WORKERS.DEV SUBDOMAIN ===');
  const subdomain = await cfApi('/accounts/' + accountId + '/workers/subdomain');
  console.log('Status:', subdomain.status);
  if (subdomain.body.result) console.log('Subdomain:', JSON.stringify(subdomain.body.result));
  if (subdomain.body.errors && subdomain.body.errors.length) console.log('Errors:', JSON.stringify(subdomain.body.errors));

  // 5. Try to deploy the worker
  console.log('\n=== STEP 5: DEPLOY WORKER ===');
  const workerCode = fs.readFileSync(path.join(__dirname, 'worker.js'), 'utf8');
  const boundary = '----CloudflareBoundary' + Date.now();
  const metadata = JSON.stringify({
    main_module: 'worker.js',
    compatibility_date: '2024-01-01'
  });

  let multipartBody = '';
  multipartBody += '--' + boundary + '\r\n';
  multipartBody += 'Content-Disposition: form-data; name="metadata"\r\n';
  multipartBody += 'Content-Type: application/json\r\n\r\n';
  multipartBody += metadata + '\r\n';
  multipartBody += '--' + boundary + '\r\n';
  multipartBody += 'Content-Disposition: form-data; name="worker.js"; filename="worker.js"\r\n';
  multipartBody += 'Content-Type: application/javascript+module\r\n\r\n';
  multipartBody += workerCode + '\r\n';
  multipartBody += '--' + boundary + '--\r\n';

  const uploadRes = await cfApi(
    '/accounts/' + accountId + '/workers/scripts/khan-md-domain-router',
    'PUT',
    multipartBody,
    'multipart/form-data; boundary=' + boundary
  );

  console.log('Upload Status:', uploadRes.status);
  if (uploadRes.body) {
    console.log('Success:', uploadRes.body.success);
    if (uploadRes.body.errors && uploadRes.body.errors.length) {
      console.log('Errors:', JSON.stringify(uploadRes.body.errors));
    }
    if (uploadRes.body.result) {
      console.log('Worker ID:', uploadRes.body.result.id);
      console.log('Modified:', uploadRes.body.result.modified_on);
    }
  }

  // 6. Enable workers.dev route
  if (uploadRes.status === 200 && uploadRes.body && uploadRes.body.success) {
    console.log('\n=== STEP 6: ENABLE WORKERS.DEV ROUTE ===');
    const enableRes = await cfApi(
      '/accounts/' + accountId + '/workers/scripts/khan-md-domain-router/subdomain',
      'POST',
      JSON.stringify({ enabled: true }),
      'application/json'
    );
    console.log('Enable Status:', enableRes.status);
    console.log('Result:', JSON.stringify(enableRes.body));
  }
}

main().catch(err => console.error('Fatal:', err.message));
