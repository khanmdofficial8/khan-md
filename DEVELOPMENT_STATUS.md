# KHAN MD — DEVELOPMENT STATUS & AUDIT REPORT
### POWERED BY MOAZZAM

**Last Updated:** Advanced Custom Domain System (`.changedomain`), Cloudflare Workers Edge Integration, and Cyber Menu Expansion Completed  
**Bot Name:** KHAN MD  
**Developer:** MOAZZAM  
**Engine:** Node.js + Baileys Multi-Device  
**Active Test Pass Rate:** 100% (All Automated Tests Passing across All Test Suites)

---

## 📊 Summary Statistics
- **Total Unique Plugins Registered:** 90 Plugins
- **Total Aliases Configured:** 200 Aliases
- **Categories Defined:** 10 Categories (including Cyber Menu, Main Menu & Utility & Tools)
- **Advanced Custom Domain & Edge Routing Engine:** Complete `.changedomain` command (`.customdomain`, `.domain`, `.cdomain`) in Cyber Menu. Supports alias creation, custom link resolution, update, deletion, domain switching, and status inspection. Powered by a dual-engine architecture: local high-performance reverse-proxy & redirect server (`src/web/server.js`) plus Cloudflare Workers edge deployment (`cloudflare-worker/worker.js`) running on the 100% free Cloudflare Workers plan (`workers.dev` and custom domains with free universal SSL/TLS).
- **WhatsApp Group ID Finder Engine:** Complete `.groupid` command (`.groups`, `.grouplist`, `.allgroups`, `.mygroups`) utilizing official Baileys `sock.groupFetchAllParticipating()`. Features alphabetical sorting by group name, dynamic multi-page pagination, short-lived 30-second memory cache with force refresh flag (`-r`), and strict owner-only authentication with automatic private-chat routing to prevent exposing group IDs in public chats.
- **Global Native CTA Channel Button Engine:** Automatic centralized outgoing message wrapper attaching the official WhatsApp Channel (`https://whatsapp.com/channel/0029Vb92kTaDjiOee0phEv3N`) as a native interactive `cta_url` button with label `VIEW CHANNEL` and official Newsletter Attribution Badge (`120363433034449857@newsletter`). Message bodies and captions remain completely clean with ZERO visible raw URLs.
- **WhatsApp Channel JID Extractor:** Complete `.jid` command with Method A (interactive 2-step prompt with 2-minute TTL) & Method B (direct link argument), URL validation, group invite link rejection, Baileys `sock.newsletterMetadata` integration, and stylish copy-friendly card formatting.
- **Group Security & Protection Engine:** Complete `.antibadword`, `.antispam`, and `.antilink` moderation engine with shared cumulative warnings (1/3, 2/3, 3/3 strikes, 4th strike automated kick), automatic message deletion, group administrator verification, admin/owner exemptions, and persistent database storage (`data/database.json`).
- **Global Access Control System:** Complete `.public` & `.private` mode management with persistent storage, paired-account verification, and silent blocking for unauthorized commands in private mode.
- **Music Audio Delivery:** Real playable 128kbps MP3 audio stream delivery (`.play`, `.song`, `.music`, `.mp3`) with FFmpeg pipeline.
- **Global Auto Typing:** Real WhatsApp `composing` presence indicators across private & group chats.
- **Global Auto React:** Implemented with 12 Emojis, context detection, queue rate limiter, and persistent storage.
- **Web Portal:** Minimal pairing portal & live web dashboard running at `http://localhost:3000`.
- **Database Engine:** Persistent JSON Store with Auto-Backup (`data/database.json`).

---

## 🛡️ Group Security & Protection System Architecture

| Feature | Commands | Enforcement Logic | Action on Violation |
| :--- | :--- | :--- | :--- |
| **Anti Badword** | `.antibadword on/off/status` | Boundary-aware regex covering English & Roman Urdu profanity (`mc`, `bc`, `tmkc`, `tmk`, `madarchod`, `gandu`, `mkl`, `bkl`, `fuck u`, `fuck you`, `bhen chod`, `bhenchod`, `behenchod`, `loda`) + punctuation/spacing variations (`b.c`, `b c`, `g-a-n-d-u`). Strict word boundary to avoid innocent substring false positives. | Auto-delete message + 1 strike (4th strike = Kick) |
| **Anti Spam** | `.antispam on/off/status` | Rapid flood detection (5 msgs in 8s) & Duplicate identical spam (3 identical in 15s). Single-burst cooldown (10s) suppresses duplicate warnings. | Auto-delete spam burst + 1 strike (4th strike = Kick) |
| **Anti Link** | `.antilink on/off/status` | WhatsApp group invite links (`chat.whatsapp.com/...`, `wa.me/...`), standard HTTP/HTTPS URLs, www links, disguised `[dot]` formats. Safe against decimals, version numbers & punctuation. | Auto-delete link message + 1 strike (4th strike = Kick) |
| **Shared Warning System** | `.warnings [@user]`, `.resetwarn @user` | Centralized cumulative warning tracker shared across Badword, Spam, and Link systems. 3 strikes warn with details; 4th strike triggers automated member removal. | Warnings 1/3, 2/3, 3/3; Removal on 4th strike |
| **Message Deletion** | Integrated | Deletes offending messages using genuine Baileys `{ delete: key }`. Verifies bot admin permissions before claiming deletion. | Silent removal of offending chat stanzas |
| **Exemptions & Verification** | Automatic | Group Administrators, Group Owner, Bot Account (`key.fromMe`), and Bot Owner are strictly exempted from moderation. Non-admin bots notify group admins without making false claims. | Full protection for administrative staff |

---

## 👥 Group ID Finder System Architecture (`.groupid`)

| Component | Specification |
| :--- | :--- |
| **Command & Aliases** | `.groupid`, `.groups`, `.grouplist`, `.allgroups`, `.mygroups` |
| **Category** | `utility` (Integrated in `.utilitymenu`, `.menu`, and Web Dashboard) |
| **Baileys Method** | `sock.groupFetchAllParticipating()` — Queries WhatsApp multi-device server for real participating group metadata |
| **Metadata Extraction** | Extract `metadata.subject` (Group Name) and `metadata.id` (`120363XXXXXXXXXX@g.us`) |
| **Data Integrity** | Zero fake/mock IDs; strict alphabetical sorting; 100% real participating groups |
| **Pagination Engine** | 10 groups per page; formatted as `GROUP INFORMATION (Page X/Y)`; copy-friendly individual lines (`ID: <jid>`) |
| **Caching Engine** | 30-second in-memory cache to prevent WhatsApp query rate-limits; `-r` or `refresh` flag forces cache refresh |
| **Security & Privacy** | Restricted strictly to authenticated Bot Owner; if executed in group chats, routes group list to owner's private chat |

---

## 🧪 Comprehensive Automated Test Coverage (91/91 Passed)

1. `tests/testPhase1.js` — **14/14 PASS** (Core config, plugins, aliases, permissions, base commands, dashboard API)
2. `tests/testModeSystem.js` — **9/9 PASS** (Public & private mode access, silent ignore, paired-device verification, persistence)
3. `tests/testAutoTyping.js` — **11/11 PASS** (Real composing presence updates, multi-chat isolation, restart persistence)
4. `tests/testAutoReact.js` — **12/12 PASS** (Emoji reactions, context detection, deduplication, owner toggle)
5. `tests/testPlayCommand.js` — **8/8 PASS** (Real audio stream download, FFmpeg 128kbps MP3 conversion, WhatsApp audio delivery, zero temp file residue)
6. `tests/testSecuritySystem.js` — **10/10 PASS** (Badword matching, false positive prevention, link detection, spam flood/duplicate detection, single-burst cooldown, shared warnings accumulation, 4th strike removal, admin exemptions, non-admin bot behavior, commands execution, restart persistence)
7. `tests/testJidCommand.js` — **10/10 PASS** (Method A interactive pending link prompt with 2-minute TTL, Method B direct link argument, URL validation, group link rejection, Baileys newsletterMetadata integration, response card formatting)
8. `tests/testChannelPromotion.js` — **11/11 PASS** (Centralized outgoing message wrapper, .ping, .ai, .menu, category menus, error responses, image captions, dedicated audio follow-up cards, group chats, duplicate prevention, non-message event bypassing, Baileys metadata pre-caching)
9. `tests/testGroupIdCommand.js` — **9/9 PASS** (Plugin registration in registry and .utilitymenu, Baileys metadata extraction and alphabetical sorting, owner execution in private chat, empty list handling, 25-group pagination over 3 pages, unauthorized access blocked with zero leakage, group chat privacy DM routing, 30s cache with force refresh flag, timeout & network error resilience)

---

## 🚀 Running Verification Commands
- `node tests/testGroupIdCommand.js` -> Runs Group ID Finder test suite (9 tests)
- `node tests/testChannelPromotion.js` -> Runs Global Channel Promotion test suite (11 tests)
- `node tests/testJidCommand.js` -> Runs Channel JID Extractor test suite (10 tests)
- `node tests/testSecuritySystem.js` -> Runs Group Security test suite (10 tests)
- `node tests/testModeSystem.js` -> Runs Mode System test suite (9 tests)
- `node tests/testPlayCommand.js` -> Runs .play audio downloader test suite (8 tests)
- `node tests/testPhase1.js` -> Runs Phase 1 test suite (14 tests)
- `node index.js` -> Starts KHAN MD Bot Engine & Web Dashboard on port 3000
