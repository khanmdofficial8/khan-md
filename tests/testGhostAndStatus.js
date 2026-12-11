const assert = require('assert');
const db = require('../src/database/db');
const config = require('../src/config/config');
const pluginLoader = require('../src/core/pluginLoader');
const ghostService = require('../src/services/ghostService');
const statusService = require('../src/services/statusService');
const autoTypingService = require('../src/services/autoTypingService');

const run = async () => {
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  GHOST MODE & STATUS AUTOMATION TESTS   ');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

  // Snapshot original automation settings to restore after tests
  const originalAutomation = JSON.parse(JSON.stringify(db.getSettings().automation || {}));

  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    console.log(`✅ [PASS] ${name}`);
    passed++;
  };

  try {
    pluginLoader.loadAll();

    // Mock live WhatsApp socket with server privacy state tracking
    const createMockSocket = (initialPrivacy = { last: 'all', online: 'all', readreceipts: 'all' }) => {
      const serverPrivacy = { ...initialPrivacy };
      const calls = {
        presence: [],
        readMessages: [],
        sendReceipts: [],
        sendReceipt: [],
        sendMessage: [],
        privacyUpdates: []
      };

      const sock = {
        user: { id: `${config.ownerNumbers[0]}:1@s.whatsapp.net`, name: 'KHAN MD' },
        ws: { isOpen: true },
        serverPrivacy,
        calls,
        fetchPrivacySettings: async () => ({ ...serverPrivacy }),
        updateLastSeenPrivacy: async (val) => {
          serverPrivacy.last = val;
          calls.privacyUpdates.push(['last', val]);
        },
        updateOnlinePrivacy: async (val) => {
          serverPrivacy.online = val;
          calls.privacyUpdates.push(['online', val]);
        },
        updateReadReceiptsPrivacy: async (val) => {
          serverPrivacy.readreceipts = val;
          calls.privacyUpdates.push(['readreceipts', val]);
        },
        sendPresenceUpdate: async (type, jid) => {
          calls.presence.push({ type, jid });
        },
        readMessages: async (keys) => {
          calls.readMessages.push(keys);
        },
        sendReceipts: async (keys, type) => {
          calls.sendReceipts.push({ keys, type });
        },
        sendReceipt: async (jid, participant, ids, type) => {
          calls.sendReceipt.push({ jid, participant, ids, type });
        },
        sendMessage: async (jid, content, options) => {
          calls.sendMessage.push({ jid, content, options });
          return { key: { id: `sent_${Date.now()}` } };
        }
      };

      ghostService.wrapSocket(sock);
      return sock;
    };

    const execCmd = async (cmdName, args = [], sock = null, isOwner = true) => {
      const cmd = pluginLoader.getCommand(cmdName);
      assert(cmd, `Command .${cmdName} must be registered`);
      const replies = [];
      const sender = isOwner ? `${config.ownerNumbers[0]}@s.whatsapp.net` : '19998887777@s.whatsapp.net';
      await cmd.execute({
        sock,
        args,
        text: args.join(' '),
        from: sender,
        sender,
        isOwner,
        isSenderOwner: isOwner,
        rawMessage: { key: { remoteJid: sender, fromMe: isOwner } },
        reply: async (msg) => {
          replies.push(typeof msg === 'string' ? msg : msg.text);
        },
        config,
        pluginLoader
      });
      return replies;
    };

    await test('All Ghost Mode & Status Automation commands registered', () => {
      const expected = [
        'ghostmode', 'hideonline', 'hideseen', 'hidetyping', 'hiderecording', 'hideview',
        'autostatus', 'autoview', 'statuslike', 'statussave', 'statusreact', 'statusreply', 'automenu'
      ];
      for (const name of expected) {
        assert(pluginLoader.getCommand(name), `Missing command: ${name}`);
      }
    });

    await test('.automenu renders both Ghost Mode and Status Automation sections', async () => {
      const replies = await execCmd('automenu');
      assert(replies[0].includes('GHOST MODE'));
      assert(replies[0].includes('STATUS AUTOMATION'));
    });

    await test('Non-owner cannot toggle Ghost Mode or Status Automation', async () => {
      const sock = createMockSocket();
      const r1 = await execCmd('hideonline', ['on'], sock, false);
      const r2 = await execCmd('autoview', ['on'], sock, false);
      assert(r1[0].includes('Only the configured owner'));
      assert(r2[0].includes('Only the configured owner'));
    });

    await test('.ghostmode all and .ghostmode on activate all 5 features & server privacy', async () => {
      db.updateSettings((s) => {
        s.automation.ghostPrivacyBackup = null;
        s.automation.ghost = { hideOnline: false, hideSeen: false, hideTyping: false, hideRecording: false, hideView: false };
      });
      const sock = createMockSocket({ last: 'contacts', online: 'all', readreceipts: 'all' });

      await execCmd('ghostmode', ['all'], sock);
      assert.strictEqual(ghostService.isFullyActive(), true);
      assert.strictEqual(sock.serverPrivacy.last, 'none');
      assert.strictEqual(sock.serverPrivacy.online, 'match_last_seen');
      assert.strictEqual(sock.serverPrivacy.readreceipts, 'none');

      await execCmd('ghostmode', ['off'], sock);
      assert.strictEqual(ghostService.activeCount(), 0);
      assert.strictEqual(sock.serverPrivacy.last, 'contacts');
      assert.strictEqual(sock.serverPrivacy.online, 'all');
      assert.strictEqual(sock.serverPrivacy.readreceipts, 'all');

      await execCmd('ghostmode', ['on'], sock);
      assert.strictEqual(ghostService.isFullyActive(), true);
    });

    await test('Individual Ghost Mode commands operate independently', async () => {
      const sock = createMockSocket();
      await execCmd('ghostmode', ['all'], sock);

      // Turning off hideOnline must NOT disable hideSeen, hideTyping, hideRecording, hideView
      await execCmd('hideonline', ['off'], sock);
      const g1 = ghostService.getGhost();
      assert.strictEqual(g1.hideOnline, false);
      assert.strictEqual(g1.hideSeen, true);
      assert.strictEqual(g1.hideTyping, true);
      assert.strictEqual(g1.hideRecording, true);
      assert.strictEqual(g1.hideView, true);
      assert.strictEqual(sock.serverPrivacy.readreceipts, 'none');

      // Turning off hideSeen must NOT affect other flags
      await execCmd('hideseen', ['off'], sock);
      const g2 = ghostService.getGhost();
      assert.strictEqual(g2.hideSeen, false);
      assert.strictEqual(g2.hideTyping, true);
      assert.strictEqual(sock.serverPrivacy.readreceipts, 'all');

      await execCmd('hidetyping', ['off'], sock);
      await execCmd('hiderecording', ['off'], sock);
      await execCmd('hideview', ['off'], sock);
      assert.strictEqual(ghostService.activeCount(), 0);
    });

    await test('Socket wrappers suppress available, composing, recording, read, and read-self receipts', async () => {
      const sock = createMockSocket();
      await execCmd('ghostmode', ['all'], sock);
      sock.calls.presence.length = 0;
      sock.calls.readMessages.length = 0;
      sock.calls.sendReceipts.length = 0;
      sock.calls.sendReceipt.length = 0;

      await sock.sendPresenceUpdate('available');
      await sock.sendPresenceUpdate('composing', '923001234567@s.whatsapp.net');
      await sock.sendPresenceUpdate('recording', '923001234567@s.whatsapp.net');
      assert.strictEqual(sock.calls.presence.length, 0, 'All hidden presence updates must be suppressed');

      await sock.readMessages([{ remoteJid: '923001234567@s.whatsapp.net', id: 'm1' }]);
      await sock.readMessages([{ remoteJid: 'status@broadcast', id: 's1' }]);
      await sock.sendReceipts([{ remoteJid: '923001234567@s.whatsapp.net', id: 'm2' }], 'read-self');
      await sock.sendReceipts([{ remoteJid: 'status@broadcast', id: 's2' }], 'read-self');
      await sock.sendReceipt('923001234567@s.whatsapp.net', undefined, ['m3'], 'read-self');
      await sock.sendReceipt('status@broadcast', '923001234567@s.whatsapp.net', ['s3'], 'read-self');

      assert.strictEqual(sock.calls.readMessages.length, 0);
      assert.strictEqual(sock.calls.sendReceipts.length, 0);
      assert.strictEqual(sock.calls.sendReceipt.length, 0);

      // Delivery receipts (type=undefined) must NOT be blocked
      await sock.sendReceipt('923001234567@s.whatsapp.net', undefined, ['m4'], undefined);
      assert.strictEqual(sock.calls.sendReceipt.length, 1);

      await execCmd('ghostmode', ['off'], sock);
    });

    await test('applyAccountPrivacy does not overwrite phone privacy when Ghost features are OFF', async () => {
      const sock = createMockSocket({ last: 'contacts', online: 'match_last_seen', readreceipts: 'none' });
      await execCmd('ghostmode', ['off'], sock);
      sock.serverPrivacy.last = 'contacts';
      sock.serverPrivacy.readreceipts = 'none';
      sock.calls.privacyUpdates.length = 0;

      await ghostService.applyAccountPrivacy(sock);
      assert.strictEqual(sock.calls.privacyUpdates.length, 0, 'Should not send privacy IQs when Ghost Mode is OFF');
      assert.strictEqual(sock.serverPrivacy.last, 'contacts');
    });

    await test('Status Automation commands, duplicate prevention, and protocolMessage filtering', async () => {
      statusService.processedStatusIds.clear();
      const sock = createMockSocket();

      await execCmd('statusreact', ['🔥'], sock);
      await execCmd('statusreply', ['Awesome!'], sock);
      await execCmd('autostatus', ['all'], sock);

      const st = statusService.getStatus();
      assert.strictEqual(st.autoView, true);
      assert.strictEqual(st.autoLike, true);
      assert.strictEqual(st.autoSave, true);
      assert.strictEqual(st.autoReply, true);
      assert.strictEqual(st.reactionEmoji, '🔥');
      assert.strictEqual(st.replyText, 'Awesome!');

      // Protocol message (deleted status) should be ignored completely
      await statusService.processIncomingStatus(sock, {
        key: { remoteJid: 'status@broadcast', id: 'REVOKED_1', participant: '923001112233@s.whatsapp.net' },
        message: { protocolMessage: { type: 0 } }
      });
      assert.strictEqual(sock.calls.readMessages.length, 0);
      assert.strictEqual(sock.calls.sendMessage.length, 0);

      // Valid text status -> view + like + reply
      await statusService.processIncomingStatus(sock, {
        key: { remoteJid: 'status@broadcast', id: 'VALID_STATUS_1', participant: '923001112233@s.whatsapp.net' },
        message: { extendedTextMessage: { text: 'Hello World' } }
      });
      assert.strictEqual(sock.calls.readMessages.length, 1);
      assert.strictEqual(sock.calls.sendMessage.length, 2); // react + reply

      // Duplicate upsert -> ignored
      await statusService.processIncomingStatus(sock, {
        key: { remoteJid: 'status@broadcast', id: 'VALID_STATUS_1', participant: '923001112233@s.whatsapp.net' },
        message: { extendedTextMessage: { text: 'Hello World' } }
      });
      assert.strictEqual(sock.calls.readMessages.length, 1);
      assert.strictEqual(sock.calls.sendMessage.length, 2);

      // Hide Status View ON -> blocks view, like, reply
      await execCmd('hideview', ['on'], sock);
      await statusService.processIncomingStatus(sock, {
        key: { remoteJid: 'status@broadcast', id: 'VALID_STATUS_2', participant: '923001112233@s.whatsapp.net' },
        message: { extendedTextMessage: { text: 'Hidden check' } }
      });
      assert.strictEqual(sock.calls.readMessages.length, 1);
      assert.strictEqual(sock.calls.sendMessage.length, 2);

      await execCmd('autostatus', ['off'], sock);
      assert.strictEqual(statusService.activeCount(), 0);
    });

    await test('autoTypingService respects hideTyping flag', async () => {
      const sock = createMockSocket();
      autoTypingService.setEnabled(true, sock);
      await execCmd('hidetyping', ['on'], sock);
      sock.calls.presence.length = 0;

      autoTypingService.processIncomingMessage(sock, {
        key: { remoteJid: '923009998877@s.whatsapp.net', id: 'MSG_1' },
        message: { conversation: 'hi' }
      });
      assert.strictEqual(sock.calls.presence.length, 0);
    });

    console.log(`\n🎉 ALL ${passed} GHOST & STATUS AUTOMATION TESTS PASSED!`);
  } finally {
    ghostService.stopPrivacyGuard();
    autoTypingService.stopAll(null);
    db.updateSettings((s) => {
      s.automation = originalAutomation;
    });
    db.saveNow();
  }
};

run().catch((err) => {
  console.error('❌ TEST FAILED:', err);
  process.exit(1);
});
