/**
 * KHAN MD — Group ID Finder Command Test Suite
 * Developer: MOAZZAM
 * 
 * Verifies:
 * TEST 1: Owner execution in private chat (real data extraction)
 * TEST 2: Alphabetical sorting and JID matching (real metadata format)
 * TEST 3: Empty group list handling
 * TEST 4: Pagination handling across multiple pages
 * TEST 5: Unauthorized execution blocked with zero info leakage
 * TEST 6: Integration with pluginLoader and .utilitymenu
 * TEST 7: Network error & timeout resilience
 */

const assert = require('assert');
const groupFinderService = require('../src/services/groupFinderService');
const groupidCmd = require('../src/commands/utility/groupid');
const pluginLoader = require('../src/core/pluginLoader');
const menuGenerator = require('../src/menus/menuGenerator');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING KHAN MD .groupid COMMAND VERIFICATION TEST SUITE');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  function record(name, status) {
    total++;
    if (status) {
      passed++;
      console.log(`✅ TEST ${total}: ${name} — PASSED`);
    } else {
      console.error(`❌ TEST ${total}: ${name} — FAILED`);
    }
  }

  // --- TEST 1: Plugin Registration and Utility Menu Verification ---
  {
    groupFinderService.clearCache();
    pluginLoader.loadAll();
    const cmd = pluginLoader.getCommand('groupid');
    const utilityMenu = menuGenerator.generateCategoryMenu('utility', pluginLoader);

    const isLoaded = Boolean(cmd && cmd.name === 'groupid');
    const isOwnerOnly = cmd?.permission === 'owner';
    const hasAliases = Array.isArray(cmd?.aliases) && cmd.aliases.includes('groups');
    const inUtilityMenu = utilityMenu.includes('.groupid');

    record(
      'Plugin Registration (.groupid in registry, utility category & .utilitymenu)',
      isLoaded && isOwnerOnly && hasAliases && inUtilityMenu
    );
  }

  // --- TEST 2: Real Baileys Metadata Parsing & Alphabetical Sorting ---
  {
    groupFinderService.clearCache();
    const mockGroupsData = {
      '120363222222222222@g.us': {
        id: '120363222222222222@g.us',
        subject: 'Zeta Testing Group',
        participants: [{}, {}, {}],
        owner: '923447363056@s.whatsapp.net'
      },
      '120363111111111111@g.us': {
        id: '120363111111111111@g.us',
        subject: 'Alpha Developers Hub',
        participants: [{}, {}],
        owner: '923447363056@s.whatsapp.net'
      },
      '120363333333333333@g.us': {
        id: '120363333333333333@g.us',
        subject: 'Beta Testers',
        participants: [{}],
        owner: '923447363056@s.whatsapp.net'
      }
    };

    const mockSock = {
      groupFetchAllParticipating: async () => mockGroupsData
    };

    const groups = await groupFinderService.fetchAllGroups(mockSock, { forceRefresh: true });

    const countMatches = groups.length === 3;
    const sortedAlpha = groups[0].subject === 'Alpha Developers Hub' &&
                        groups[1].subject === 'Beta Testers' &&
                        groups[2].subject === 'Zeta Testing Group';
    const jidMatches = groups[0].id === '120363111111111111@g.us' &&
                       groups[1].id === '120363333333333333@g.us' &&
                       groups[2].id === '120363222222222222@g.us';

    record(
      'Baileys Metadata Extraction & Alphabetical Sorting',
      countMatches && sortedAlpha && jidMatches
    );
  }

  // --- TEST 3: Owner Execution in Private Chat (.groupid) ---
  {
    groupFinderService.clearCache();
    const mockGroupsData = {
      '120363123456@g.us': { id: '120363123456@g.us', subject: 'Testing Group' },
      '120363789012@g.us': { id: '120363789012@g.us', subject: 'Friends Group' }
    };

    const mockSock = {
      groupFetchAllParticipating: async () => mockGroupsData
    };

    let replySent = '';
    const mockReply = async (msg) => { replySent = msg; };

    await groupidCmd.execute({
      sock: mockSock,
      args: [],
      reply: mockReply,
      from: '923447363056@s.whatsapp.net',
      sender: '923447363056@s.whatsapp.net',
      isGroup: false,
      isOwner: true,
      isSenderOwner: true
    });

    const hasHeader = replySent.includes('GROUP INFORMATION');
    const hasTotal = replySent.includes('Total Groups: 2');
    const hasGroup1 = replySent.includes('1. Friends Group') && replySent.includes('ID: 120363789012@g.us');
    const hasGroup2 = replySent.includes('2. Testing Group') && replySent.includes('ID: 120363123456@g.us');
    const hasBranding = replySent.includes('POWERED BY MOAZZAM');

    record(
      'Owner Execution in Private Chat (Formatted List with Real IDs)',
      hasHeader && hasTotal && hasGroup1 && hasGroup2 && hasBranding
    );
  }

  // --- TEST 4: Empty Group List Handling ---
  {
    groupFinderService.clearCache();
    const mockSock = {
      groupFetchAllParticipating: async () => ({})
    };

    let replySent = '';
    const mockReply = async (msg) => { replySent = msg; };

    await groupidCmd.execute({
      sock: mockSock,
      args: [],
      reply: mockReply,
      from: '923447363056@s.whatsapp.net',
      sender: '923447363056@s.whatsapp.net',
      isGroup: false,
      isOwner: true,
      isSenderOwner: true
    });

    const hasEmptyNotice = replySent.includes('No WhatsApp groups were found for the connected account.');
    const hasZeroTotal = replySent.includes('Total Groups: 0');

    record('Empty Group List Notice', hasEmptyNotice && hasZeroTotal);
  }

  // --- TEST 5: Pagination with 25 Groups Across 3 Pages ---
  {
    groupFinderService.clearCache();
    const mockGroupsData = {};
    for (let i = 1; i <= 25; i++) {
      const padded = String(i).padStart(2, '0');
      const jid = `12036399999999${padded}@g.us`;
      mockGroupsData[jid] = {
        id: jid,
        subject: `Community Group ${padded}`
      };
    }

    const mockSock = {
      groupFetchAllParticipating: async () => mockGroupsData
    };

    // Page 1
    let replyPage1 = '';
    await groupidCmd.execute({
      sock: mockSock,
      args: ['1'],
      reply: async (msg) => { replyPage1 = msg; },
      from: '923447363056@s.whatsapp.net',
      sender: '923447363056@s.whatsapp.net',
      isGroup: false,
      isOwner: true,
      isSenderOwner: true
    });

    // Page 2
    let replyPage2 = '';
    await groupidCmd.execute({
      sock: mockSock,
      args: ['2'],
      reply: async (msg) => { replyPage2 = msg; },
      from: '923447363056@s.whatsapp.net',
      sender: '923447363056@s.whatsapp.net',
      isGroup: false,
      isOwner: true,
      isSenderOwner: true
    });

    // Page 3
    let replyPage3 = '';
    await groupidCmd.execute({
      sock: mockSock,
      args: ['3'],
      reply: async (msg) => { replyPage3 = msg; },
      from: '923447363056@s.whatsapp.net',
      sender: '923447363056@s.whatsapp.net',
      isGroup: false,
      isOwner: true,
      isSenderOwner: true
    });

    const p1Valid = replyPage1.includes('Page: 1/3') && replyPage1.includes('1. Community Group 01') && replyPage1.includes('10. Community Group 10');
    const p2Valid = replyPage2.includes('Page: 2/3') && replyPage2.includes('11. Community Group 11') && replyPage2.includes('20. Community Group 20');
    const p3Valid = replyPage3.includes('Page: 3/3') && replyPage3.includes('21. Community Group 21') && replyPage3.includes('25. Community Group 25');

    record('Pagination Support (25 Groups over 3 pages with correct numbering)', p1Valid && p2Valid && p3Valid);
  }

  // --- TEST 6: Unauthorized User Execution (Access Denied & Zero Leakage) ---
  {
    groupFinderService.clearCache();
    const mockSock = {
      groupFetchAllParticipating: async () => ({
        '120363111@g.us': { id: '120363111@g.us', subject: 'Secret Group' }
      })
    };

    let replySent = '';
    const mockReply = async (msg) => { replySent = msg; };

    await groupidCmd.execute({
      sock: mockSock,
      args: [],
      reply: mockReply,
      from: '923999888777@s.whatsapp.net',
      sender: '923999888777@s.whatsapp.net',
      isGroup: false,
      isOwner: false,
      isSenderOwner: false,
      isPairedAccount: false
    });

    const isAccessDenied = replySent.includes('ACCESS DENIED') || replySent.includes('Permission Required');
    const zeroLeakage = !replySent.includes('Secret Group') && !replySent.includes('120363111@g.us');

    record('Security & Permission Guard (Non-owner blocked with zero leak)', isAccessDenied && zeroLeakage);
  }

  // --- TEST 7: Group Chat Privacy Guard (Routes to DM to prevent public group leak) ---
  {
    groupFinderService.clearCache();
    const mockGroupsData = {
      '120363123456@g.us': { id: '120363123456@g.us', subject: 'Private Group' }
    };

    let dmSent = '';
    let groupReplySent = '';

    const mockSock = {
      groupFetchAllParticipating: async () => mockGroupsData,
      sendMessage: async (targetJid, payload) => {
        if (targetJid === '923447363056@s.whatsapp.net') {
          dmSent = payload.text;
        }
      }
    };

    await groupidCmd.execute({
      sock: mockSock,
      args: [],
      reply: async (msg) => { groupReplySent = msg; },
      from: '120363999999@g.us', // in a group
      sender: '923447363056@s.whatsapp.net',
      isGroup: true,
      isOwner: true,
      isSenderOwner: true
    });

    const dmHasList = dmSent.includes('Private Group') && dmSent.includes('120363123456@g.us');
    const groupHasNotice = groupReplySent.includes('PRIVACY NOTICE') && !groupReplySent.includes('Private Group');

    record('Group Chat Privacy Routing (DMs list to owner, keeps group safe)', dmHasList && groupHasNotice);
  }

  // --- TEST 8: Cache Mechanism Performance & Force Refresh ---
  {
    groupFinderService.clearCache();
    let apiCallCount = 0;
    const mockSock = {
      groupFetchAllParticipating: async () => {
        apiCallCount++;
        return {
          '120363123@g.us': { id: '120363123@g.us', subject: 'Cached Group' }
        };
      }
    };

    await groupFinderService.fetchAllGroups(mockSock); // Call 1
    await groupFinderService.fetchAllGroups(mockSock); // Call 2 (cached)
    assert.strictEqual(apiCallCount, 1, 'Second fetch must use cache');

    await groupFinderService.fetchAllGroups(mockSock, { forceRefresh: true }); // Call 3 (refresh)
    assert.strictEqual(apiCallCount, 2, 'Force refresh must hit API');

    record('30-second Cache Performance & Force Refresh Flag', true);
  }

  // --- TEST 9: Error & Timeout Handling ---
  {
    groupFinderService.clearCache();
    const mockTimeoutSock = {
      groupFetchAllParticipating: () => new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Connection timed out')), 20);
      })
    };

    let replySent = '';
    await groupidCmd.execute({
      sock: mockTimeoutSock,
      args: [],
      reply: async (msg) => { replySent = msg; },
      from: '923447363056@s.whatsapp.net',
      sender: '923447363056@s.whatsapp.net',
      isGroup: false,
      isOwner: true,
      isSenderOwner: true
    });

    const errorHandled = replySent.includes('Failed to retrieve WhatsApp groups') && replySent.includes('Connection timed out');
    record('Error and Timeout Handling', errorHandled);
  }

  console.log('\n================================================================');
  console.log(`📊 FINAL RESULT: ${passed}/${total} TESTS PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('================================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
