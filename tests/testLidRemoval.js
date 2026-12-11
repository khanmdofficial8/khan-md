const assert = require('assert');
const permissions = require('../src/core/permissions');
const securityService = require('../src/services/securityService');

console.log('--- Testing LID Bot Admin & Participant Removal Resolution ---');

// Bot LID from auth/lid-mapping-923447363056.json is 18172157657131
const botPn = '923447363056';
const botLid = '18172157657131';
const mockSock = {
  user: {
    id: `${botPn}:6@s.whatsapp.net`,
    lid: `${botLid}:6@lid`,
    name: 'moazzam'
  }
};

// Case 1: WhatsApp group where bot is admin with its LID
const participants = [
  { id: `${botLid}@lid`, admin: 'admin' },
  { id: '923111111111@s.whatsapp.net', admin: 'superadmin' },
  { id: '193858314985670@lid', admin: null } // Member 2 with LID
];

const isBotAdminResult = permissions.isBotAdmin(participants, mockSock.user.id, mockSock);
console.log('isBotAdmin with LID in participants:', isBotAdminResult);
assert.strictEqual(isBotAdminResult, true, 'Bot must be recognized as admin when group uses LID format');

// Case 2: Candidate resolution for member
const memberNumber = '923190228599'; // Reverse maps to 193858314985670
const candidates = securityService.findParticipantJids(participants, `${memberNumber}:12@s.whatsapp.net`, memberNumber);
console.log('Resolved candidates:', candidates);
assert(candidates.includes('193858314985670@lid'), 'Must resolve exact LID participant from group metadata');
assert(candidates.includes(`${memberNumber}@s.whatsapp.net`), 'Must include PN normalized JID');
assert(!candidates.some(c => c.includes(':12')), 'Must strip device indices');

console.log('✅ LID Admin & Member Removal Resolution test passed successfully!');
