/**
 * KHAN MD - Utility commands test harness
 * Executes every utility plugin with real media processing (ffmpeg).
 * WhatsApp network calls are replaced by a mock socket; all local processing is real.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');

const FIXTURES = path.join(process.cwd(), 'temp', 'utility-test');
fs.rmSync(FIXTURES, { recursive: true, force: true });
fs.mkdirSync(FIXTURES, { recursive: true });

execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x1e88e5:s=320x240', '-frames:v', '1', path.join(FIXTURES, 'img.jpg')]);
execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-t', '2', '-pix_fmt', 'yuv420p', path.join(FIXTURES, 'vid.mp4')]);

const IMAGE_BUFFER = fs.readFileSync(path.join(FIXTURES, 'img.jpg'));
const VIDEO_BUFFER = fs.readFileSync(path.join(FIXTURES, 'vid.mp4'));

const mediaUtils = require('../src/helpers/mediaUtils');
const stickerUtils = require('../src/helpers/stickerUtils');
const pluginLoader = require('../src/core/pluginLoader');
const config = require('../src/config/config');

// Real sticker generated from the real image through the production converter.
const STICKER_BUFFER = stickerUtils.convertToSticker(IMAGE_BUFFER, 'image/jpeg', false);

const results = [];
let failed = 0;

function check(name, condition, detail = '') {
  const pass = Boolean(condition);
  if (!pass) failed++;
  results.push({ name, pass, detail });
  console.log(`${pass ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const BOT_JID = '923000000000:32@s.whatsapp.net';
const USER_JID = '923001112233@s.whatsapp.net';
const GROUP_JID = '120363000000000001@g.us';

function makeSock(profileBehavior = 'ok') {
  const sent = [];
  const sock = {
    user: { id: BOT_JID },
    sent,
    sendMessage: async (jid, content, options) => {
      sent.push({ jid, content, options });
      return { key: { id: `MOCK${sent.length}` } };
    },
    profilePictureUrl: async (jid) => {
      if (profileBehavior === 'ok' && jid.startsWith('1234567890')) return 'https://example.com/pic.jpg';
      throw new Error('not-authorized');
    }
  };
  return sock;
}

function makeContext({ sock, rawMessage, args = [], text = '', from = USER_JID, sender = USER_JID, isGroup = false, groupMetadata = null }) {
  const sent = sock.sent;
  const reply = async (content) => {
    sent.push({ jid: from, content: typeof content === 'string' ? { text: content } : content, options: {} });
    return { key: { id: `R${sent.length}` } };
  };
  return {
    sock,
    rawMessage,
    messageInfo: { from, sender },
    from,
    sender,
    senderNumber: sender.split('@')[0],
    isGroup,
    groupMetadata,
    isSenderOwner: true,
    isSenderAdmin: false,
    isBotAdminUser: false,
    command: '',
    args,
    text,
    reply,
    config,
    pluginLoader
  };
}

const command = (name) => {
  const plugin = pluginLoader.getCommand(name);
  if (!plugin) throw new Error(`Command not loaded: ${name}`);
  return plugin;
};

const lastText = (sock) => {
  const item = [...sock.sent].reverse().find((s) => s.content && typeof s.content.text === 'string');
  return item ? item.content.text : '';
};

const lastMedia = (sock, kind) => [...sock.sent].reverse().find((s) => s.content && s.content[kind]);

async function run() {
  pluginLoader.loadAll();
  mediaUtils.downloadMessage = async () => IMAGE_BUFFER; // default stub, overridden per test

  // ---------- .jid ----------
  {
    const sock = makeSock();
    const raw = { key: { remoteJid: USER_JID, fromMe: false }, message: { conversation: '.jid' } };
    await command('jid').execute(makeContext({ sock, rawMessage: raw }));
    const text = lastText(sock);
    check('.jid shows user/chat/bot JIDs', text.includes(USER_JID) && text.includes(BOT_JID) && text.includes('JID INFO'), text.split('\n')[1] || '');
  }
  {
    const jidService = require('../src/services/jidService');
    const original = jidService.extractChannelJid;
    let captured = null;
    jidService.extractChannelJid = async ({ input, reply }) => { captured = input; await reply('CHANNEL_OK'); };
    const sock = makeSock();
    const raw = { key: { remoteJid: USER_JID }, message: { conversation: '.jid link' } };
    await command('jid').execute(makeContext({ sock, rawMessage: raw, args: ['https://whatsapp.com/channel/ABC123'] }));
    jidService.extractChannelJid = original;
    check('.jid keeps channel-link extraction', captured === 'https://whatsapp.com/channel/ABC123' && lastText(sock) === 'CHANNEL_OK');
  }

  // ---------- .quoted ----------
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.quoted',
          contextInfo: {
            stanzaId: 'QUOTED123',
            participant: '923004445566@s.whatsapp.net',
            quotedMessage: { conversation: 'Hello KHAN MD' }
          }
        }
      }
    };
    await command('quoted').execute(makeContext({ sock, rawMessage: raw }));
    const text = lastText(sock);
    check('.quoted shows text quote details', text.includes('QUOTED123') && text.includes('923004445566') && text.includes('Hello KHAN MD'), '');
  }
  {
    const sock = makeSock();
    const raw = { key: { remoteJid: USER_JID }, message: { conversation: '.quoted' } };
    await command('quoted').execute(makeContext({ sock, rawMessage: raw }));
    check('.quoted handles missing quote', lastText(sock).includes('Reply to a message'), '');
  }

  // ---------- .save ----------
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.save',
          contextInfo: {
            stanzaId: 'IMGQUOTE1',
            participant: '923004445566@s.whatsapp.net',
            quotedMessage: { imageMessage: { mimetype: 'image/jpeg', fileLength: IMAGE_BUFFER.length, caption: 'photo' } }
          }
        }
      }
    };
    mediaUtils.downloadMessage = async () => IMAGE_BUFFER;
    await command('save').execute(makeContext({ sock, rawMessage: raw }));
    const doc = lastMedia(sock, 'document');
    check('.save returns quoted image as document', doc && doc.content.mimetype === 'image/jpeg' && doc.content.fileName.endsWith('.jpg') && doc.content.document.equals(IMAGE_BUFFER));
  }
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.save',
          contextInfo: { stanzaId: 'TXT1', participant: '923004445566@s.whatsapp.net', quotedMessage: { conversation: 'just text' } }
        }
      }
    };
    await command('save').execute(makeContext({ sock, rawMessage: raw }));
    check('.save rejects non-media quote', lastText(sock).includes('no downloadable media'));
  }

  // ---------- .sticker ----------
  {
    const sock = makeSock();
    const raw = { key: { remoteJid: USER_JID }, message: { imageMessage: { mimetype: 'image/jpeg', caption: '.sticker' } } };
    mediaUtils.downloadMessage = async () => IMAGE_BUFFER;
    await command('sticker').execute(makeContext({ sock, rawMessage: raw }));
    const st = lastMedia(sock, 'sticker');
    check('.sticker converts attached image', st && Buffer.isBuffer(st.content.sticker) && stickerUtils.isWebp(st.content.sticker), st ? `${st.content.sticker.length} bytes` : '');
  }
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.sticker',
          contextInfo: { stanzaId: 'VIDQ1', participant: '923004445566@s.whatsapp.net', quotedMessage: { videoMessage: { mimetype: 'video/mp4', seconds: 2 } } }
        }
      }
    };
    mediaUtils.downloadMessage = async () => VIDEO_BUFFER;
    await command('sticker').execute(makeContext({ sock, rawMessage: raw }));
    const st = lastMedia(sock, 'sticker');
    check('.sticker converts quoted video', st && stickerUtils.isWebp(st.content.sticker), st ? `${st.content.sticker.length} bytes` : '');
  }
  {
    const sock = makeSock();
    const raw = { key: { remoteJid: USER_JID }, message: { conversation: '.sticker' } };
    await command('sticker').execute(makeContext({ sock, rawMessage: raw }));
    check('.sticker handles no media', lastText(sock).includes('Reply to an image or video'));
  }

  // ---------- .take ----------
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.take My Pack | Moazzam',
          contextInfo: { stanzaId: 'STKQ1', participant: '923004445566@s.whatsapp.net', quotedMessage: { stickerMessage: { mimetype: 'image/webp' } } }
        }
      }
    };
    mediaUtils.downloadMessage = async () => STICKER_BUFFER;
    await command('take').execute(makeContext({ sock, rawMessage: raw, text: 'My Pack | Moazzam' }));
    const st = lastMedia(sock, 'sticker');
    const exif = st ? stickerUtils.readStickerExif(st.content.sticker) : null;
    check('.take rewrites pack name and author',
      exif && exif['sticker-pack-name'] === 'My Pack' && exif['sticker-pack-publisher'] === 'Moazzam',
      exif ? JSON.stringify(exif) : 'no exif');
  }

  // ---------- .toimg ----------
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.toimg',
          contextInfo: { stanzaId: 'STKQ2', participant: '923004445566@s.whatsapp.net', quotedMessage: { stickerMessage: { mimetype: 'image/webp' } } }
        }
      }
    };
    mediaUtils.downloadMessage = async () => STICKER_BUFFER;
    await command('toimg').execute(makeContext({ sock, rawMessage: raw }));
    const img = lastMedia(sock, 'image');
    const png = img && Buffer.isBuffer(img.content.image) ? img.content.image : null;
    check('.toimg converts sticker to PNG', png && png.slice(0, 4).toString('hex') === '89504e47', png ? `${png.length} bytes` : '');
  }

  // ---------- .getpic ----------
  {
    const sock = makeSock('ok');
    const raw = {
      key: { remoteJid: GROUP_JID, participant: USER_JID },
      message: {
        extendedTextMessage: {
          text: '.getpic',
          contextInfo: { mentionedJid: ['1234567890@s.whatsapp.net'], stanzaId: 'M1' }
        }
      }
    };
    await command('getpic').execute(makeContext({ sock, rawMessage: raw, isGroup: true }));
    const img = lastMedia(sock, 'image');
    check('.getpic sends accessible profile picture', img && img.content.image.url === 'https://example.com/pic.jpg' && img.content.mentions.includes('1234567890@s.whatsapp.net'));
  }
  {
    const sock = makeSock('deny');
    const raw = { key: { remoteJid: USER_JID }, message: { conversation: '.getpic' } };
    await command('getpic').execute(makeContext({ sock, rawMessage: raw }));
    check('.getpic reports privacy-restricted picture', lastText(sock).includes('No accessible profile picture'));
  }

  // ---------- .groupinfo ----------
  {
    const sock = makeSock();
    const groupMetadata = {
      id: GROUP_JID,
      subject: 'KHAN MD Test Group',
      owner: '923004445566@s.whatsapp.net',
      creation: 1700000000,
      desc: 'Test group description',
      participants: [
        { id: USER_JID, admin: 'admin' },
        { id: '923004445566@s.whatsapp.net', admin: null },
        { id: '923007778899@s.whatsapp.net', admin: null }
      ]
    };
    const raw = { key: { remoteJid: GROUP_JID, participant: USER_JID }, message: { conversation: '.groupinfo' } };
    await command('groupinfo').execute(makeContext({ sock, rawMessage: raw, isGroup: true, groupMetadata, from: GROUP_JID }));
    const text = lastText(sock);
    check('.groupinfo shows group metadata',
      text.includes('KHAN MD Test Group') && text.includes(GROUP_JID) && text.includes('Total Members:* 3') && text.includes('Total Admins:* 1'));
  }

  // ---------- .device ----------
  {
    const sock = makeSock();
    const raw = {
      key: { remoteJid: USER_JID, fromMe: false },
      message: {
        messageContextInfo: {
          deviceListMetadata: {
            senderKeyHash: Buffer.from('abcdef1234567890', 'hex'),
            senderTimestamp: 1700000000,
            recipientKeyHash: Buffer.from('ffeeddccbbaa9988', 'hex'),
            recipientTimestamp: 1700000100
          }
        },
        extendedTextMessage: { text: '.device' }
      }
    };
    await command('device').execute(makeContext({ sock, rawMessage: raw }));
    const text = lastText(sock);
    check('.device shows available metadata', text.includes('Sender Key Hash') && text.includes('abcdef123456'));
  }
  {
    const sock = makeSock();
    const raw = { key: { remoteJid: USER_JID }, message: { conversation: '.device' } };
    await command('device').execute(makeContext({ sock, rawMessage: raw }));
    check('.device never invents metadata', lastText(sock).includes('No device metadata'));
  }

  // ---------- Menu integration ----------
  {
    const menuGenerator = require('../src/menus/menuGenerator');
    const utilityMenu = menuGenerator.generateCategoryMenu('utility', pluginLoader);
    const required = ['jid', 'quoted', 'save', 'sticker', 'take', 'toimg', 'getpic', 'groupinfo', 'device'];
    const missing = required.filter((name) => !utilityMenu.includes(`*${config.prefix}${name}*`));
    check('Utility menu lists all 9 commands', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : 'all present');

    const groupMenu = menuGenerator.generateCategoryMenu('group', pluginLoader);
    check('Group menu still lists groupinfo', groupMenu.includes(`*${config.prefix}groupinfo*`));
  }

  // ---------- temp cleanup ----------
  {
    const leftovers = fs.existsSync(path.join(process.cwd(), 'temp', 'sticker'))
      ? fs.readdirSync(path.join(process.cwd(), 'temp', 'sticker'))
      : [];
    check('Sticker temp files cleaned up', leftovers.length === 0, leftovers.length ? leftovers.join(', ') : '');
  }

  fs.rmSync(FIXTURES, { recursive: true, force: true });

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${'='.repeat(50)}\n ${passed}/${results.length} utility checks passed\n${'='.repeat(50)}`);
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error('HARNESS ERROR:', err);
  process.exit(1);
});
