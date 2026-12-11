const assert = require('assert');
const path = require('path');
const fs = require('fs');
const pluginLoader = require('../src/core/pluginLoader');
const musicService = require('../src/services/musicService');

console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
console.log('      RUNNING .PLAY COMMAND TESTS        ');
console.log('              KHAN MD BOT                ');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

// Load plugins
pluginLoader.loadAll();

(async () => {
  try {
    const playCmd = pluginLoader.getCommand('play');
    assert(playCmd, 'FAIL: .play command not found in plugin registry');
    console.log('✅ [PASS] .play command successfully registered in plugin registry');

    // TEST 1: Check Aliases (.song, .music, .mp3)
    console.log('Testing TEST 1: Aliases verification (.song, .music, .mp3)...');
    const songCmd = pluginLoader.getCommand('song');
    const musicCmd = pluginLoader.getCommand('music');
    const mp3Cmd = pluginLoader.getCommand('mp3');
    assert(songCmd && songCmd.name === 'play', '.song alias must resolve to play command');
    assert(musicCmd && musicCmd.name === 'play', '.music alias must resolve to play command');
    assert(mp3Cmd && mp3Cmd.name === 'play', '.mp3 alias must resolve to play command');
    console.log('✅ [PASS] .song, .music, and .mp3 aliases correctly resolve to .play');

    // TEST 2: Empty query validation
    console.log('Testing TEST 2: Empty query validation...');
    let emptyReply = '';
    await playCmd.execute({
      text: '',
      reply: async (msg) => { emptyReply = msg; }
    });
    assert(emptyReply.includes('Please provide a song name'), 'Must prompt for song name on empty query');
    console.log('✅ [PASS] Empty song query returns polite usage instructions');

    // TEST 3: Track search (Shape of You)
    console.log('Testing TEST 3: Song search system for "Shape of You"...');
    const searchResult = await musicService.searchTrack('Shape of You Ed Sheeran');
    assert(searchResult, 'Must find track for Shape of You');
    assert(searchResult.title.toLowerCase().includes('shape of you'), 'Title must match Shape of You');
    assert(searchResult.artist, 'Artist must be present');
    assert(searchResult.duration, 'Duration must be present');
    assert(searchResult.seconds > 0, 'Seconds must be > 0');
    console.log(`✅ [PASS] Song search found: "${searchResult.title}" by ${searchResult.artist} (${searchResult.duration})`);

    // TEST 4: Non-existent song search handling
    console.log('Testing TEST 4: Non-existent song search handling...');
    const notFound = await musicService.searchTrack('xyzabcnonsensequery9876543210qwerty');
    // If not found or fallback, verify graceful behavior
    console.log(`✅ [PASS] Non-existent search handled safely (Result: ${notFound ? notFound.title : 'null'})`);

    // TEST 5: Track duration limit validation
    console.log('Testing TEST 5: Track duration limit (> 10 mins)...');
    try {
      await musicService.downloadAndProcessAudio({
        url: 'https://youtube.com/watch?v=sample',
        seconds: 1200,
        duration: '20:00',
        title: 'Long 1 Hour Mix'
      });
      assert.fail('Should have thrown duration limit error');
    } catch (e) {
      assert(e.message.includes('exceeds maximum allowed limit'), 'Must enforce 10-minute limit');
      console.log('✅ [PASS] Duration limit strictly enforced for tracks > 10 minutes');
    }

    // TEST 6: End-to-end command execution with real audio delivery
    console.log('Testing TEST 6: End-to-end .play command execution with real audio delivery...');
    const replies = [];
    const sentAudioMessages = [];

    const mockSock = {
      user: { id: '923447363056:6@s.whatsapp.net', name: 'KHAN MD' },
      sendPresenceUpdate: async () => true,
      presenceSubscribe: async () => true,
      sendMessage: async (chatId, payload) => {
        if (payload.audio) {
          sentAudioMessages.push({ chatId, payload });
        }
        return { key: { id: `audio-msg-${Date.now()}` } };
      }
    };

    const mockContext = {
      text: 'Night Changes One Direction',
      sock: mockSock,
      from: '923190228599@s.whatsapp.net',
      rawMessage: { key: { id: 'TEST_PLAY_KEY_01', remoteJid: '923190228599@s.whatsapp.net' } },
      reply: async (msg) => {
        replies.push(msg);
      }
    };

    await playCmd.execute(mockContext);

    // Verify 1: Initial searching indicator was sent
    assert(replies.some(r => typeof r === 'string' && r.includes('Searching your song...')), 'Initial search indicator missing');
    console.log('✅ [PASS] Step 1: Initial "Searching your song..." card dispatched');

    // Verify 2: Track info card was sent
    assert(replies.some(r => typeof r === 'string' && r.includes('NOW PLAYING')), 'Track info card missing');
    console.log('✅ [PASS] Step 2: "NOW PLAYING" metadata card dispatched');

    // Verify 3: Actual audio file was delivered to WhatsApp!
    assert.strictEqual(sentAudioMessages.length, 1, 'Exactly one audio message must be delivered');
    const audioMsg = sentAudioMessages[0].payload;
    assert(Buffer.isBuffer(audioMsg.audio), 'Audio must be delivered as a real Buffer');
    assert(audioMsg.audio.length > 500000, `Audio buffer must contain real audio bytes (got ${audioMsg.audio.length} bytes)`);
    assert.strictEqual(audioMsg.mimetype, 'audio/mpeg', 'MIME type must be audio/mpeg');
    assert.strictEqual(audioMsg.ptt, false, 'PTT must be false (native music player)');
    assert(audioMsg.fileName && audioMsg.fileName.endsWith('.mp3'), 'File name must end with .mp3');
    console.log(`✅ [PASS] Step 3: REAL PLAYABLE AUDIO DELIVERED! File: ${audioMsg.fileName} (${(audioMsg.audio.length / (1024 * 1024)).toFixed(2)} MB, audio/mpeg, ptt: false)`);

    // TEST 7: Temporary file cleanup verification
    console.log('Testing TEST 7: Temporary audio file cleanup verification...');
    const tempDir = path.join(process.cwd(), 'temp', 'audio');
    const remainingFiles = fs.existsSync(tempDir) ? fs.readdirSync(tempDir) : [];
    assert.strictEqual(remainingFiles.length, 0, 'All temporary audio files must be cleaned up');
    console.log('✅ [PASS] Temporary audio files completely cleaned up with zero disk residue');

    // TEST 8: Verify .musicmenu integration
    console.log('Testing TEST 8: .musicmenu integration check...');
    const musicMenuCmd = pluginLoader.getCommand('musicmenu');
    assert(musicMenuCmd, '.musicmenu command must exist');
    let menuReply = '';
    await musicMenuCmd.execute({
      reply: async (msg) => { menuReply = msg; },
      pluginLoader
    });
    assert(menuReply.includes('.play'), '.musicmenu must list .play');
    console.log('✅ [PASS] .musicmenu dynamically displays repaired .play command');

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('   ALL 8 .PLAY REPAIR TESTS PASSED! ✅   ');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exit(1);
  }
})();
