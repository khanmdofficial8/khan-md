const assert = require('assert');
const pluginLoader = require('../src/core/pluginLoader');
const vv = require('../src/commands/main/vv');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('       RUNNING .VV COMMAND TESTS         ');
console.log('          KHAN MD BOT                    ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

pluginLoader.loadAll();

const MEDIA_KEY = Buffer.from('0123456789abcdef0123456789abcdef');

const createMockContext = () => {
  const sent = [];
  return {
    sent,
    reply: async (payload) => {
      sent.push(payload);
      return { messageId: 'test-reply-id' };
    }
  };
};

const createMockStream = (data) => {
  return async function* () {
    yield Buffer.from(data);
  };
};

const makeCommand = (quotedMessage, stanzaId) => ({
  message: {
    extendedTextMessage: {
      text: '.vv',
      contextInfo: Object.assign(
        { quotedMessage },
        stanzaId ? { stanzaId } : {}
      )
    }
  }
});

let passed = 0;
const pass = (name) => { passed++; console.log(`✅ [PASS] ${name}`); };

(async () => {
  // TEST 1: Aliases and loader integrity
  console.log('Testing TEST 1: Aliases & loader integrity...');
  {
    for (const alias of ['viewonce', 'readviewonce', 'antiviewonce', 'rvo']) {
      assert(vv.aliases.includes(alias), `Alias ${alias} missing`);
      assert(pluginLoader.getCommand(alias), `Alias ${alias} not registered`);
    }
    assert(pluginLoader.getCommand('vv'), 'vv command missing');
    assert(pluginLoader.getCommand('ping'), 'Unrelated command (ping) missing');
    assert(pluginLoader.getCommand('menu'), 'Unrelated command (menu) missing');
    pass('Aliases viewonce/readviewonce/antiviewonce/rvo preserved; other commands intact');
  }

  // TEST 2: Wrapper unwrapping (all supported structures)
  console.log('Testing TEST 2: Message wrapper unwrapping...');
  {
    const cases = [
      [{ viewOnceMessage: { message: { imageMessage: { mimetype: 'image/jpeg' } } } }, 'imageMessage', true],
      [{ viewOnceMessageV2: { message: { videoMessage: { mimetype: 'video/mp4' } } } }, 'videoMessage', true],
      [{ viewOnceMessageV2Extension: { message: { audioMessage: { mimetype: 'audio/ogg' } } } }, 'audioMessage', true],
      [{ ephemeralMessage: { message: { viewOnceMessageV2: { message: { imageMessage: {} } } } } }, 'imageMessage', true],
      [{ documentWithCaptionMessage: { message: { imageMessage: {} } } }, 'imageMessage', false],
      [{ imageMessage: {} }, 'imageMessage', false]
    ];
    for (const [msg, expectedType, expectedWrapped] of cases) {
      const { inner, isWrappedViewOnce } = vv.unwrapContent(msg);
      assert(inner[expectedType], `Expected ${expectedType} after unwrap`);
      assert.strictEqual(isWrappedViewOnce, expectedWrapped, 'view-once wrapper flag mismatch');
      assert.strictEqual(vv.getMediaType(inner), expectedType, 'media type detection mismatch');
    }
    pass('Unwraps viewOnceMessage / V2 / V2Extension / ephemeral / documentWithCaption');
  }

  // TEST 3: Key/location checks (empty mediaKey must be rejected)
  console.log('Testing TEST 3: mediaKey & location validation...');
  {
    assert.strictEqual(vv.hasMediaKey({ mediaKey: Buffer.alloc(0) }), false, 'Empty mediaKey must be false');
    assert.strictEqual(vv.hasMediaKey({ mediaKey: MEDIA_KEY }), true, 'Valid mediaKey must be true');
    assert.strictEqual(vv.canDownload({ mediaKey: MEDIA_KEY, directPath: '/v/t1' }), true, 'directPath counts as location');
    assert.strictEqual(vv.canDownload({ mediaKey: MEDIA_KEY, url: 'https://mmg.whatsapp.net/x' }), true, 'url counts as location');
    assert.strictEqual(vv.canDownload({ mediaKey: MEDIA_KEY }), false, 'Key without location cannot download');
    assert.strictEqual(vv.canDownload({ mediaKey: Buffer.alloc(0), url: 'https://x' }), false, 'Empty key cannot download');
    pass('Empty mediaKey rejected; url/directPath requirements enforced');
  }

  // TEST 4: View-once image (viewOnceMessage wrapper) end-to-end
  console.log('Testing TEST 4: View-once image via viewOnceMessage...');
  {
    const ctx = createMockContext();
    const rawMessage = makeCommand({
      viewOnceMessage: {
        message: {
          imageMessage: { mimetype: 'image/jpeg', caption: 'Hi', mediaKey: MEDIA_KEY, directPath: '/v/img1' }
        }
      }
    });
    const downloader = async () => createMockStream('IMAGE_BYTES')();
    await vv.execute({ rawMessage, reply: ctx.reply, customDownloader: downloader });

    const out = ctx.sent[0];
    assert(out && Buffer.isBuffer(out.image), 'Must send image buffer');
    assert.strictEqual(out.image.toString(), 'IMAGE_BYTES');
    assert.strictEqual(out.mimetype, 'image/jpeg');
    assert.strictEqual(out.caption, 'Hi');
    pass('Stream downloader → image delivered');
  }

  // TEST 5: View-once video (V2 wrapper) end-to-end
  console.log('Testing TEST 5: View-once video via viewOnceMessageV2...');
  {
    const ctx = createMockContext();
    const rawMessage = makeCommand({
      viewOnceMessageV2: {
        message: {
          videoMessage: { mimetype: 'video/mp4', caption: 'Clip', mediaKey: MEDIA_KEY, directPath: '/v/vid1' }
        }
      }
    });
    const downloader = async () => createMockStream('VIDEO_BYTES')();
    await vv.execute({ rawMessage, reply: ctx.reply, customDownloader: downloader });

    const out = ctx.sent[0];
    assert(out && Buffer.isBuffer(out.video), 'Must send video buffer');
    assert.strictEqual(out.video.toString(), 'VIDEO_BYTES');
    assert.strictEqual(out.caption, 'Clip');
    assert.strictEqual(out.mimetype, 'video/mp4');
    pass('Video delivered with caption');
  }

  // TEST 6: View-once voice note (V2Extension wrapper) end-to-end
  console.log('Testing TEST 6: View-once voice note via viewOnceMessageV2Extension...');
  {
    const ctx = createMockContext();
    const rawMessage = makeCommand({
      viewOnceMessageV2Extension: {
        message: {
          audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, mediaKey: MEDIA_KEY, directPath: '/v/aud1' }
        }
      }
    });
    const downloader = async () => createMockStream('VOICE_BYTES')();
    await vv.execute({ rawMessage, reply: ctx.reply, customDownloader: downloader });

    const out = ctx.sent[0];
    assert(out && Buffer.isBuffer(out.audio), 'Must send audio buffer');
    assert.strictEqual(out.audio.toString(), 'VOICE_BYTES');
    assert.strictEqual(out.ptt, true);
    pass('Voice note delivered with ptt=true');
  }

  // TEST 7: Buffer-returning custom downloader + ephemeral wrapper
  console.log('Testing TEST 7: Buffer downloader + ephemeral wrapper...');
  {
    const ctx = createMockContext();
    const rawMessage = makeCommand({
      ephemeralMessage: {
        message: {
          viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/png', mediaKey: MEDIA_KEY, directPath: '/v/e1' } } }
        }
      }
    });
    const downloader = async () => Buffer.from('BUFFER_IMAGE');
    await vv.execute({ rawMessage, reply: ctx.reply, customDownloader: downloader });

    const out = ctx.sent[0];
    assert(out && Buffer.isBuffer(out.image), 'Buffer downloader must yield image payload');
    assert.strictEqual(out.image.toString(), 'BUFFER_IMAGE');
    pass('Buffer custom downloader handled (no stream crash)');
  }

  // TEST 8: Cache recovery (quoted copy stripped → media recovered from arrival cache)
  console.log('Testing TEST 8: Cache recovery for stripped quotes...');
  {
    const sock = { ev: { on: () => {} } };
    const state = vv.getState(sock);
    const arrival = {
      key: { id: 'ARRIVAL_ID_1', remoteJid: '123@s.whatsapp.net' },
      message: {
        viewOnceMessageV2: {
          message: { imageMessage: { mimetype: 'image/jpeg', mediaKey: MEDIA_KEY, directPath: '/v/cache1', caption: 'cached' } }
        }
      }
    };
    const entry = vv.cacheViewOnce(state, arrival);
    assert(entry, 'Arrival with mediaKey must be cached');

    const ctx = createMockContext();
    const rawMessage = makeCommand(
      {
        viewOnceMessageV2: {
          message: { imageMessage: { mimetype: 'image/jpeg', mediaKey: Buffer.alloc(0), url: '' } }
        }
      },
      'ARRIVAL_ID_1'
    );
    const downloader = async () => createMockStream('CACHED_BYTES')();
    await vv.execute({ sock, rawMessage, reply: ctx.reply, customDownloader: downloader });

    const out = ctx.sent[0];
    assert(out && Buffer.isBuffer(out.image), 'Cached media must be delivered despite stripped quote');
    assert.strictEqual(out.image.toString(), 'CACHED_BYTES');
    assert.strictEqual(out.caption, 'cached');
    pass('Stripped quoted view-once recovered from arrival cache');
  }

  // TEST 9: No quoted message
  console.log('Testing TEST 9: No quoted message...');
  {
    const ctx = createMockContext();
    await vv.execute({ rawMessage: { message: { conversation: '.vv' } }, reply: ctx.reply });
    const out = ctx.sent[0];
    assert(typeof out === 'string' && out.includes('reply to a View-Once'), 'Must ask user to reply to a view-once');
    pass('Missing quote handled with clear prompt');
  }

  // TEST 10: Quoted plain text
  console.log('Testing TEST 10: Quoted text message...');
  {
    const ctx = createMockContext();
    await vv.execute({ rawMessage: makeCommand({ conversation: 'hello' }), reply: ctx.reply });
    const out = ctx.sent[0];
    assert(typeof out === 'string' && out.includes("not a View-Once"), 'Text quote must be rejected');
    pass('Text quote rejected cleanly');
  }

  // TEST 11: Quoted normal (non view-once) media
  console.log('Testing TEST 11: Quoted normal media (not view-once)...');
  {
    const ctx = createMockContext();
    await vv.execute({
      rawMessage: makeCommand({ imageMessage: { mimetype: 'image/jpeg', mediaKey: MEDIA_KEY, directPath: '/v/n1' } }),
      reply: ctx.reply
    });
    const out = ctx.sent[0];
    assert(typeof out === 'string' && out.includes("not a View-Once"), 'Normal media must be rejected');
    pass('Non view-once media rejected with truthful message');
  }

  // TEST 12: Media genuinely unavailable (stripped quote, no cache, no resend API)
  console.log('Testing TEST 12: Unavailable media path...');
  {
    const ctx = createMockContext();
    await vv.execute({
      rawMessage: makeCommand(
        { viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/jpeg', mediaKey: Buffer.alloc(0) } } } },
        'UNKNOWN_ID'
      ),
      reply: ctx.reply
    });
    const out = ctx.sent[0];
    assert(typeof out === 'string' && out.includes('unavailable'), 'Must report unavailability honestly');
    pass('Unavailable media reported honestly (no fake recovery)');
  }

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(` ALL ${passed} .VV COMMAND TESTS PASSED! ✅`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
})().catch((err) => {
  console.error('\n❌ TEST FAILED:', err.message);
  process.exit(1);
});
