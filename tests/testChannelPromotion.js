/**
 * KHAN MD — Comprehensive Automated Test Suite for Native CTA Channel Promotion System
 * Developer: MOAZZAM
 */

const assert = require('assert');
const config = require('../src/config/config');
const channelPromotionService = require('../src/services/channelPromotionService');
const commandHandler = require('../src/core/commandHandler');
const pluginLoader = require('../src/core/pluginLoader');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD NATIVE CTA CHANNEL BUTTON SYSTEM TESTS');
  console.log('   (ZERO RAW URL IN MESSAGE TEXT — NATIVE PROMOTION & CTA)');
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

  // Load all plugins
  pluginLoader.loadAll();

  const OFFICIAL_URL = config.channelUrl;
  console.log(`[Config] Target Channel URL: ${OFFICIAL_URL}`);
  console.log(`[Config] Target Button Label: ${config.channelButtonText}\n`);

  // Helper to extract buttons and body from sent message payload
  function inspectSentMessage(msg) {
    if (!msg) return { bodyText: '', buttons: [], preview: null };
    const payload = msg.content || msg.message || {};
    const bodyText = payload.text || '';
    const buttons = payload.interactiveButtons || [];
    const preview = payload.linkPreview || null;
    return { bodyText, buttons, preview };
  }

  // Helper to create mock socket
  function createMockSock() {
    const sentMessages = [];
    const sock = {
      user: { id: '923447363056:6@s.whatsapp.net' },
      sentMessages,
      sendMessage: async (jid, content, options) => {
        const msg = { jid, content, options, id: 'MSG_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) };
        sentMessages.push(msg);
        return { key: { remoteJid: jid, id: msg.id }, message: content };
      }
    };
    channelPromotionService.wrapSocket(sock);
    return sock;
  }

  // -------------------------------------------------------------
  // TEST 1: .ping Command — NO Raw URL in Body Text & Native CTA Attached
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    const rawMessage = {
      key: { remoteJid: '923001112233@s.whatsapp.net', id: 'TEST_PING_1' },
      message: { conversation: '.ping' }
    };
    const messageInfo = {
      from: '923001112233@s.whatsapp.net',
      sender: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233',
      body: '.ping',
      isGroup: false,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    await commandHandler.handle({ sock, rawMessage, messageInfo });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons, preview } = inspectSentMessage(sent);

    const hasNoRawUrl = !bodyText.includes('whatsapp.com/channel');
    const hasCtaButton = buttons.length === 1 && buttons[0].name === 'cta_url';
    const params = JSON.parse(buttons[0]?.buttonParamsJson || '{}');

    const hasNewsletterInfo = 
      sent.content?.contextInfo?.forwardedNewsletterMessageInfo?.newsletterJid === '120363433034449857@newsletter';

    record('TEST 1 (.ping): Body has zero raw URL, contains valid cta_url button, linkPreview and channel JID header',
      hasNoRawUrl &&
      hasCtaButton &&
      params.display_text === 'VIEW CHANNEL' &&
      params.url === OFFICIAL_URL &&
      preview &&
      preview['matched-text'] === OFFICIAL_URL &&
      hasNewsletterInfo);
  }

  // -------------------------------------------------------------
  // TEST 2: .ai Response — Zero Raw URL in Body & Native CTA Attached
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    const rawMessage = {
      key: { remoteJid: '923001112233@s.whatsapp.net', id: 'TEST_AI_1' },
      message: { conversation: '.ai hello' }
    };
    const messageInfo = {
      from: '923001112233@s.whatsapp.net',
      sender: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233',
      body: '.ai hello',
      isGroup: false,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    await commandHandler.handle({ sock, rawMessage, messageInfo });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons } = inspectSentMessage(sent);

    const hasNoRawUrl = !bodyText.includes('whatsapp.com/channel');
    const hasCtaButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 2 (.ai): Body has zero raw URL, delivers clean response with CTA button',
      hasNoRawUrl && hasCtaButton);
  }

  // -------------------------------------------------------------
  // TEST 3: .menu Master Menu — Zero Raw URL in Body & Native CTA Button
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    const rawMessage = {
      key: { remoteJid: '923001112233@s.whatsapp.net', id: 'TEST_MENU_1' },
      message: { conversation: '.menu' }
    };
    const messageInfo = {
      from: '923001112233@s.whatsapp.net',
      sender: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233',
      body: '.menu',
      isGroup: false,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    await commandHandler.handle({ sock, rawMessage, messageInfo });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons } = inspectSentMessage(sent);

    const hasNoRawUrl = !bodyText.includes('whatsapp.com/channel');
    const hasCtaButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 3 (.menu): Master menu text has zero raw URL, delivers with VIEW CHANNEL button',
      hasNoRawUrl && hasCtaButton);
  }

  // -------------------------------------------------------------
  // TEST 4: Category Menu (.utilitymenu) — Zero Raw URL in Body & Native CTA
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    const rawMessage = {
      key: { remoteJid: '923001112233@s.whatsapp.net', id: 'TEST_UTIL_1' },
      message: { conversation: '.utilitymenu' }
    };
    const messageInfo = {
      from: '923001112233@s.whatsapp.net',
      sender: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233',
      body: '.utilitymenu',
      isGroup: false,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    await commandHandler.handle({ sock, rawMessage, messageInfo });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons } = inspectSentMessage(sent);

    const hasNoRawUrl = !bodyText.includes('whatsapp.com/channel');
    const hasCtaButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 4 (.utilitymenu): Category menu has zero raw URL, delivers with CTA button',
      hasNoRawUrl && hasCtaButton);
  }

  // -------------------------------------------------------------
  // TEST 5: Error / Permission Notice — Zero Raw URL & Native CTA
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    const rawMessage = {
      key: { remoteJid: '923001112233@s.whatsapp.net', id: 'TEST_ERR_1' },
      message: { conversation: '.mode' }
    };
    const messageInfo = {
      from: '923001112233@s.whatsapp.net',
      sender: '923001112233@s.whatsapp.net',
      senderNumber: '923001112233',
      body: '.mode',
      isGroup: false,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: false
    };

    await commandHandler.handle({ sock, rawMessage, messageInfo });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons } = inspectSentMessage(sent);

    const hasNoRawUrl = !bodyText.includes('whatsapp.com/channel');
    const hasCtaButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 5 (Permission / Error): Dispatched notice has zero raw URL, carries CTA button',
      hasNoRawUrl && hasCtaButton);
  }

  // -------------------------------------------------------------
  // TEST 6: Media with Caption (Image) — Caption Has ZERO Raw URL
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    await sock.sendMessage('923001112233@s.whatsapp.net', {
      image: Buffer.from('fake_image_bytes'),
      caption: 'Look at this photo!'
    });

    const mediaSent = sock.sentMessages[0];
    const promoSent = sock.sentMessages[1];
    const { bodyText, buttons } = inspectSentMessage(promoSent);

    const captionHasNoUrl = !mediaSent.content.caption.includes('whatsapp.com/channel');
    const bodyHasNoUrl = !bodyText.includes('whatsapp.com/channel');
    const hasButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 6 (Image Media): Caption and follow-up text have zero raw URL; CTA button attached',
      captionHasNoUrl &&
      bodyHasNoUrl &&
      hasButton);
  }

  // -------------------------------------------------------------
  // TEST 7: Audio Media — Original Untouched & Separate Button Card Sent
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    await sock.sendMessage('923001112233@s.whatsapp.net', {
      audio: Buffer.from('fake_audio_bytes'),
      mimetype: 'audio/mpeg'
    });

    const audioSent = sock.sentMessages[0];
    const promoSent = sock.sentMessages[1];
    const { bodyText, buttons } = inspectSentMessage(promoSent);

    const audioUntouched = audioSent.content.audio && !audioSent.content.text;
    const bodyHasNoUrl = !bodyText.includes('whatsapp.com/channel');
    const hasButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 7 (Audio Media): Original audio sent intact, follow-up button card has zero raw URL',
      audioUntouched &&
      bodyHasNoUrl &&
      hasButton);
  }

  // -------------------------------------------------------------
  // TEST 8: Group Conversation Support — Preserves Mentions & Clean Text
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    const rawMessage = {
      key: { remoteJid: '120363999999999999@g.us', participant: '923005556677@s.whatsapp.net', id: 'TEST_GRP_1' },
      message: { conversation: '.ping' }
    };
    const messageInfo = {
      from: '120363999999999999@g.us',
      sender: '923005556677@s.whatsapp.net',
      senderNumber: '923005556677',
      body: '.ping',
      isGroup: true,
      isSenderOwner: false,
      isSenderAdmin: false,
      isBotAdminUser: true
    };

    await commandHandler.handle({ sock, rawMessage, messageInfo });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons } = inspectSentMessage(sent);

    const hasNoRawUrl = !bodyText.includes('whatsapp.com/channel');
    const hasCtaButton = buttons.some(b => b.name === 'cta_url');

    record('TEST 8 (Group Support): Group responses have zero raw URL and valid CTA button',
      hasNoRawUrl && hasCtaButton);
  }

  // -------------------------------------------------------------
  // TEST 9: Duplicate Prevention & Anti-Recursion
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    // Message that somehow contained the raw channel link in text
    const textWithOldUrl = `Here is our response.\nhttps://whatsapp.com/channel/0029Vb92kTaDjiOee0phEv3N\nVIEW CHANNEL`;
    await sock.sendMessage('923001112233@s.whatsapp.net', { text: textWithOldUrl });

    const sent = sock.sentMessages[0];
    const { bodyText, buttons } = inspectSentMessage(sent);

    const rawUrlCleaned = !bodyText.includes('whatsapp.com/channel');
    const exactlyOneButton = buttons.length === 1;

    record('TEST 9 (Duplicate & Legacy Cleanup): Legacy raw URLs completely stripped from body; exactly 1 button attached',
      rawUrlCleaned && exactlyOneButton);
  }

  // -------------------------------------------------------------
  // TEST 10: Non-Message Operations (Reactions & Deletions) Untouched
  // -------------------------------------------------------------
  {
    const sock = createMockSock();
    await sock.sendMessage('120363999999999999@g.us', { react: { text: '👍', key: { id: 'M1' } } });
    await sock.sendMessage('120363999999999999@g.us', { delete: { id: 'M2' } });

    const reactMsg = sock.sentMessages[0];
    const deleteMsg = sock.sentMessages[1];

    record('TEST 10 (Non-Message Operations): Reactions and deletions bypass CTA wrapping completely',
      reactMsg.content.react && !reactMsg.content.text &&
      deleteMsg.content.delete && !deleteMsg.content.text);
  }

  // -------------------------------------------------------------
  // TEST 11: LinkPreview Metadata Structure
  // -------------------------------------------------------------
  {
    const preview = channelPromotionService.getLinkPreviewPayload();
    record('TEST 11 (Channel Metadata Payload): Valid preview with canonical URL and matched-text',
      preview &&
      preview['canonical-url'] === OFFICIAL_URL &&
      preview['matched-text'] === OFFICIAL_URL &&
      preview.title === config.channelName);
  }

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('================================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
