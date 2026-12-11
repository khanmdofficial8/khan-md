/**
 * KHAN MD — Cyber Consent Portal HTML Generator
 * Developer: MOAZZAM
 * 
 * Renders high-end, responsive, cyber-themed consent, auto-redirect, and landing pages
 * with neon green (#00ff66) and electric cyan (#00f0ff) accents.
 */

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Common cyber theme CSS stylesheet
 */
const cyberStyles = `
  :root {
    --bg-dark: #070b14;
    --card-bg: rgba(13, 21, 38, 0.85);
    --border-color: rgba(0, 240, 255, 0.25);
    --neon-green: #00ff66;
    --neon-cyan: #00f0ff;
    --neon-red: #ff3366;
    --text-primary: #e6f1ff;
    --text-muted: #8892b0;
    --font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
    --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }

  * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  body {
    background-color: var(--bg-dark);
    color: var(--text-primary);
    font-family: var(--font-sans);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 20px;
    background-image: 
      radial-gradient(circle at 50% 20%, rgba(0, 240, 255, 0.08) 0%, transparent 60%),
      radial-gradient(circle at 80% 80%, rgba(0, 255, 102, 0.06) 0%, transparent 50%),
      linear-gradient(rgba(0, 240, 255, 0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(0, 240, 255, 0.03) 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 30px 30px, 30px 30px;
  }

  .portal-container {
    width: 100%;
    max-width: 580px;
    background: var(--card-bg);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    box-shadow: 0 10px 35px rgba(0, 0, 0, 0.6), 0 0 25px rgba(0, 240, 255, 0.15);
    backdrop-filter: blur(10px);
    overflow: hidden;
    position: relative;
  }

  .portal-header {
    background: rgba(10, 16, 29, 0.95);
    border-bottom: 1px solid var(--border-color);
    padding: 16px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .brand-logo {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .pulse-dot {
    width: 10px;
    height: 10px;
    background-color: var(--neon-green);
    border-radius: 50%;
    box-shadow: 0 0 10px var(--neon-green);
    animation: pulse 1.5s infinite;
  }

  @keyframes pulse {
    0% { transform: scale(0.9); opacity: 0.7; }
    50% { transform: scale(1.2); opacity: 1; }
    100% { transform: scale(0.9); opacity: 0.7; }
  }

  .brand-name {
    font-family: var(--font-mono);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 1.5px;
    color: var(--neon-cyan);
    text-shadow: 0 0 8px rgba(0, 240, 255, 0.4);
  }

  .header-badge {
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--neon-green);
    background: rgba(0, 255, 102, 0.1);
    border: 1px solid rgba(0, 255, 102, 0.3);
    padding: 3px 8px;
    border-radius: 4px;
    letter-spacing: 0.5px;
  }

  .portal-body {
    padding: 28px 24px;
  }

  .target-section {
    background: rgba(0, 0, 0, 0.35);
    border: 1px dashed rgba(0, 240, 255, 0.35);
    border-radius: 8px;
    padding: 16px;
    margin-bottom: 22px;
  }

  .target-label {
    font-family: var(--font-mono);
    font-size: 11px;
    text-transform: uppercase;
    color: var(--text-muted);
    letter-spacing: 1px;
    margin-bottom: 6px;
  }

  .target-host {
    display: flex;
    align-items: center;
    gap: 8px;
    font-family: var(--font-mono);
    font-size: 18px;
    font-weight: 700;
    color: var(--neon-cyan);
    word-break: break-all;
  }

  .target-url {
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--text-muted);
    margin-top: 6px;
    word-break: break-all;
  }

  .notice-box {
    margin-bottom: 24px;
    line-height: 1.6;
    font-size: 14px;
    color: #c5d1e8;
  }

  .notice-box p {
    margin-bottom: 12px;
  }

  .collected-items {
    background: rgba(0, 240, 255, 0.04);
    border-left: 3px solid var(--neon-cyan);
    padding: 12px 16px;
    margin: 14px 0;
    font-size: 13px;
    border-radius: 0 6px 6px 0;
  }

  .collected-items ul {
    list-style: none;
    margin-top: 6px;
  }

  .collected-items li {
    margin-bottom: 4px;
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-primary);
  }

  .collected-items li::before {
    content: "▹";
    color: var(--neon-green);
    font-family: var(--font-mono);
  }

  .progress-container {
    width: 100%;
    height: 6px;
    background: rgba(0, 240, 255, 0.15);
    border-radius: 3px;
    overflow: hidden;
    margin: 18px 0;
  }

  .progress-bar {
    width: 0%;
    height: 100%;
    background: linear-gradient(90deg, var(--neon-cyan), var(--neon-green));
    box-shadow: 0 0 10px var(--neon-green);
    animation: autoProgress 0.8s ease-in-out forwards;
  }

  @keyframes autoProgress {
    0% { width: 0%; }
    50% { width: 70%; }
    100% { width: 100%; }
  }

  .actions-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 10px;
  }

  .btn {
    width: 100%;
    padding: 14px 20px;
    font-size: 14px;
    font-weight: 700;
    font-family: var(--font-mono);
    letter-spacing: 1px;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    transition: all 0.25s ease;
    text-align: center;
    text-decoration: none;
    display: inline-block;
  }

  .btn-consent {
    background: linear-gradient(135deg, #00ff66 0%, #00cc52 100%);
    color: #05140a;
    box-shadow: 0 0 15px rgba(0, 255, 102, 0.4);
  }

  .btn-consent:hover {
    background: linear-gradient(135deg, #26ff7b 0%, #00e65c 100%);
    box-shadow: 0 0 25px rgba(0, 255, 102, 0.6);
    transform: translateY(-1px);
  }

  .btn-decline {
    background: transparent;
    color: #ff5c8a;
    border: 1px solid rgba(255, 92, 138, 0.5);
  }

  .btn-decline:hover {
    background: rgba(255, 92, 138, 0.1);
    border-color: #ff5c8a;
    box-shadow: 0 0 15px rgba(255, 92, 138, 0.3);
  }

  .portal-footer {
    background: rgba(10, 16, 29, 0.9);
    border-top: 1px solid rgba(0, 240, 255, 0.15);
    padding: 12px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: var(--text-muted);
    font-family: var(--font-mono);
  }

  .footer-links a {
    color: var(--neon-cyan);
    text-decoration: none;
  }

  .footer-links a:hover {
    text-decoration: underline;
  }

  @media (max-width: 500px) {
    .portal-body {
      padding: 20px 16px;
    }
    .portal-header {
      padding: 14px 16px;
    }
    .target-host {
      font-size: 16px;
    }
  }
`;

/**
 * Renders the Seamless Cyber Auto-Redirect Interstitial Page
 * Displays technical disclosure and automatically redirects in ~0.6-1.0s.
 * 
 * @param {{ link: object, finalDestination: string }} param0 
 * @returns {string}
 */
function renderAutoRedirectPage({ link, finalDestination }) {
  const host = escapeHtml(link.destinationHost || 'Destination');
  const destination = escapeHtml(finalDestination);
  const id = escapeHtml(link.id);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="refresh" content="1; url=${destination}">
  <title>KHAN MD — Forwarding to ${host}...</title>
  <style>${cyberStyles}</style>
</head>
<body>
  <div class="portal-container">
    <div class="portal-header">
      <div class="brand-logo">
        <div class="pulse-dot"></div>
        <span class="brand-name">KHAN MD // CYBER REDIRECT</span>
      </div>
      <span class="header-badge">REDIRECTING</span>
    </div>

    <div class="portal-body">
      <div class="target-section">
        <div class="target-label">DESTINATION TARGET</div>
        <div class="target-host">
          <span>🌐</span>
          <span>${host}</span>
        </div>
        <div class="target-url">${destination}</div>
      </div>

      <div class="progress-container">
        <div class="progress-bar"></div>
      </div>

      <div class="notice-box">
        <p style="font-size: 15px; font-weight: 600; color: var(--neon-cyan); margin-bottom: 6px;">
          ⚡ Connection Verified & Forwarding...
        </p>
        <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 8px;">
          Notice: Standard technical connection telemetry (Public IP, User-Agent, Network diagnostics) is logged for security verification.
        </p>
        <p style="font-size: 12px; color: #a0aec0;">
          You will be redirected automatically to your destination in a moment.
        </p>
      </div>

      <div class="actions-grid">
        <a href="${destination}" rel="noreferrer noopener" class="btn btn-consent" id="redirect-btn">
          CONTINUE TO DESTINATION NOW ➔
        </a>
      </div>
    </div>

    <div class="portal-footer">
      <span>DEV: MOAZZAM</span>
      <span>PROTECTED BY KHAN MD</span>
    </div>
  </div>

  <script>
    (function() {
      var dest = ${JSON.stringify(finalDestination)};
      setTimeout(function() {
        try {
          window.location.replace(dest);
        } catch(e) {
          window.location.href = dest;
        }
      }, 600);
    })();
  </script>
</body>
</html>`;
}

/**
 * Renders the Cyber Consent Page (Manual mode if needed)
 * @param {object} link 
 * @returns {string}
 */
function renderConsentPage(link) {
  const host = escapeHtml(link.destinationHost || 'External Destination');
  const destination = escapeHtml(link.destinationUrl);
  const id = escapeHtml(link.id);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD — Link Verification & Consent</title>
  <style>${cyberStyles}</style>
</head>
<body>
  <div class="portal-container">
    <div class="portal-header">
      <div class="brand-logo">
        <div class="pulse-dot"></div>
        <span class="brand-name">KHAN MD // CYBER PORTAL</span>
      </div>
      <span class="header-badge">VERIFIED LINK</span>
    </div>

    <div class="portal-body">
      <div class="target-section">
        <div class="target-label">DESTINATION TARGET DOMAIN</div>
        <div class="target-host">
          <span>🌐</span>
          <span>${host}</span>
        </div>
        <div class="target-url">${destination}</div>
      </div>

      <div class="notice-box">
        <p><strong>Notice & Visitor Consent:</strong></p>
        <p>
          You are being redirected to an external web destination. Before continuing, this security gateway requests your consent to record standard technical connection analytics for verification and diagnostics.
        </p>
        <div class="collected-items">
          <strong>Permitted Connection Diagnostics:</strong>
          <ul>
            <li>Observed public IP address and ISP</li>
            <li>Country and city geographic region</li>
            <li>Browser and Operating System version</li>
            <li>Device category and visit timestamp</li>
          </ul>
        </div>
        <p style="font-size: 12px; color: var(--text-muted);">
          🔒 <em>We respect your privacy. No personal accounts, exact GPS location, webcam, or confidential credentials are requested or accessible.</em>
        </p>
      </div>

      <div class="actions-grid">
        <form action="/t/${id}/consent" method="POST">
          <button type="submit" class="btn btn-consent">
            ⚡ ACCEPT & CONTINUE TO DESTINATION
          </button>
        </form>

        <form action="/t/${id}/decline" method="POST">
          <button type="submit" class="btn btn-decline">
            ✕ DECLINE (DO NOT RECORD ANALYTICS)
          </button>
        </form>
      </div>
    </div>

    <div class="portal-footer">
      <span>DEV: MOAZZAM</span>
      <span>PROTECTED BY KHAN MD</span>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Renders the Consent Declined confirmation page
 * @param {string} destinationUrl 
 * @returns {string}
 */
function renderDeclinedPage(destinationUrl) {
  const destination = escapeHtml(destinationUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD — Consent Declined</title>
  <style>${cyberStyles}</style>
</head>
<body>
  <div class="portal-container" style="border-color: rgba(255, 92, 138, 0.4);">
    <div class="portal-header">
      <div class="brand-logo">
        <span style="color: #ff5c8a;">🛑</span>
        <span class="brand-name" style="color: #ff5c8a;">CONSENT DECLINED</span>
      </div>
      <span class="header-badge" style="color: #ff5c8a; border-color: rgba(255, 92, 138, 0.4); background: rgba(255, 92, 138, 0.1);">
        ANALYTICS VOID
      </span>
    </div>

    <div class="portal-body">
      <div class="notice-box" style="margin-top: 10px;">
        <p style="font-size: 16px; font-weight: 700; color: #ff85a2;">You chose not to share technical analytics.</p>
        <p>In adherence to strict privacy standards, no IP address, device telemetry, or personal analytics were recorded or forwarded.</p>
        <p style="margin-top: 20px; color: var(--text-muted);">
          You may safely close this browser window, or proceed directly to your destination without any analytics collection:
        </p>
      </div>

      <div class="actions-grid" style="margin-top: 20px;">
        <a href="${destination}" rel="noreferrer noopener" class="btn" style="background: rgba(0, 240, 255, 0.15); color: var(--neon-cyan); border: 1px solid var(--neon-cyan);">
          PROCEED DIRECTLY WITHOUT ANALYTICS ➔
        </a>
      </div>
    </div>

    <div class="portal-footer">
      <span>KHAN MD PRIVACY ENGINE</span>
      <span>DEV: MOAZZAM</span>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Renders 404 Not Found Page for invalid or expired tracking links
 * @returns {string}
 */
function renderNotFoundPage() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KHAN MD — Link Not Found</title>
  <style>${cyberStyles}</style>
</head>
<body>
  <div class="portal-container" style="border-color: rgba(255, 92, 138, 0.3);">
    <div class="portal-header">
      <div class="brand-logo">
        <span style="color: #ff5c8a;">⚠️</span>
        <span class="brand-name" style="color: #ff5c8a;">404 // LINK EXPIRED</span>
      </div>
    </div>

    <div class="portal-body" style="text-align: center; padding: 40px 20px;">
      <h2 style="font-family: var(--font-mono); color: var(--text-primary); margin-bottom: 12px;">Link Not Found</h2>
      <p style="color: var(--text-muted); font-size: 14px; max-width: 400px; margin: 0 auto 24px auto;">
        This tracking link does not exist, has expired, or has been deleted by its administrator.
      </p>
    </div>

    <div class="portal-footer">
      <span>KHAN MD CYBER SYSTEM</span>
      <span>DEV: MOAZZAM</span>
    </div>
  </div>
</body>
</html>`;
}

module.exports = {
  renderAutoRedirectPage,
  renderConsentPage,
  renderDeclinedPage,
  renderNotFoundPage
};
