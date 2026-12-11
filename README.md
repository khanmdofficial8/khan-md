# ╭━━━〔 KHAN MD 〕━━━╮
### POWERED BY MOAZZAM
**Professional WhatsApp Multi-Device Modular Bot**

---

## 📌 Introduction

**KHAN MD** is an advanced, modular, high-performance WhatsApp Multi-Device bot built using **Node.js** and the **Baileys** library. Designed with a scalable plugin architecture, it allows effortless command extensions without modifying core engine files.

- **Bot Name:** KHAN MD
- **Developer & Founder:** MOAZZAM
- **Runtime:** Node.js (v18+)
- **Primary Library:** `@whiskeysockets/baileys`
- **Branding:** `POWERED BY MOAZZAM`

---

## 🚀 Features (Phase 1 Foundation)

- **Full-Screen Cyberpunk Command Center:** Interactive web dashboard (`http://localhost:3000`) with real-time command execution, interactive cards, global command search, live activity stream, plugin hot-toggle manager, and system settings.
- **Web Pairing Portal & Live Dashboard:** Beautiful web interface (`http://localhost:3000`) to pair via 8-Digit Pairing Code or QR Code right from your browser.
- **Multi-Device Authentication:** QR-code pairing and Phone Pairing Code with multi-file auth persistence (`useMultiFileAuthState`).
- **Modular Plugin Engine:** Automatic plugin discovery and registration across multiple directories, with hot-reloading support.
- **Dynamic Menu System:** Auto-generated `.menu` categorized cleanly with uptime, registered command counts, and system metrics. Never hardcoded!
- **Permission & Security System:** Owner-only, admin-only, bot-admin, group-only, and private-chat access controls.
- **Command Cooldown Engine:** Built-in anti-spam cooldown tracker per user per command.
- **Command Execution Logging:** Color-coded, timestamped console logs with `[KHAN MD]` branding.
- **Phase 1 Commands:**
  - `.ping` / `.speed` — Check bot response latency.
  - `.menu` / `.allmenu` — Dynamically generated category menu.
  - `.help [command]` — Comprehensive help center and per-command documentation.
  - `.alive` / `.status` — Verify operational status, uptime, and identity.
  - `.info` / `.system` — Detailed technical specifications, memory usage, and platform specs.
  - `.owner` / `.creator` — Official developer contact information.

---

## 📁 Project Architecture

```
KHAN-MD/
│
├── index.js                  # Main entry point & bootstrap
├── package.json              # Project metadata & dependencies
├── .env.example              # Template environment configuration
├── .gitignore                # Git ignore rules (protects auth & secrets)
├── README.md                 # Documentation
│
├── src/
│   ├── config/
│   │   └── config.js         # Centralized configuration & environment loader
│   ├── core/
│   │   ├── connection.js     # Baileys socket, QR generation, reconnection
│   │   ├── commandHandler.js # Command routing, permissions & cooldowns
│   │   ├── pluginLoader.js   # Dynamic filesystem plugin scanner
│   │   ├── messageHandler.js # Baileys message normalization & routing
│   │   └── permissions.js    # Access control & role checks
│   │
│   ├── commands/             # Categorized modular plugins
│   │   ├── info/             # ping.js, menu.js, help.js, alive.js, info.js
│   │   ├── owner/            # owner.js
│   │   ├── ai/               # (Phase 4)
│   │   ├── sticker/          # (Phase 2)
│   │   ├── downloader/       # (Phase 5)
│   │   ├── group/            # (Phase 3)
│   │   ├── protection/       # (Phase 3)
│   │   ├── search/           # (Future)
│   │   ├── fun/              # (Future)
│   │   └── utility/          # (Phase 2)
│   │
│   ├── database/             # In-memory and persistent storage layer
│   ├── helpers/              # Logger and message formatting templates
│   └── services/             # External API integration layer
│
├── auth/                     # WhatsApp Multi-Device session storage (Git ignored)
└── tests/
    └── testPhase1.js         # Automated Phase 1 test suite
```

---

## 🛠️ Installation & Setup

### 1. Prerequisites
- **Node.js** v18 or higher (`node -v`)
- **NPM** (`npm -v`)
- A smartphone with WhatsApp installed

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Edit `.env` to set your phone number as owner:
```env
BOT_NAME="KHAN MD"
DEVELOPER_NAME="MOAZZAM"
VERSION="1.0.0"

# Enter your WhatsApp number in international format without + or spaces
OWNER_NUMBERS="923001234567"
PREFIX="."
MODE="public"
SESSION_DIR="./auth"
COMMAND_COOLDOWN=3
LOG_LEVEL="silent"
```

### 4. Run the Automated Tests
```bash
npm test
```

### 5. Start the Bot & Web Portal
```bash
npm start
```
1. Console par Web Dashboard ka link aayega: `http://localhost:3000`
2. Browser mein `http://localhost:3000` open karein.
3. **Tareeqa A (Pairing Code):** Apna number dalein (e.g. `923001234567`), "Get Pairing Code" dabayein, aur 8-digit code WhatsApp mein enter karein (*Linked Devices > Link with phone number instead*).
4. **Tareeqa B (QR Code):** Browser par ya terminal mein QR Code scan karein.
5. Pair hote hi screen par "KHAN MD IS ONLINE!" aa jayega aur WhatsApp par commands work karne lagengi!

---

## ⚠️ Security & Compliance Notice

- Baileys is an unofficial WhatsApp Web integration library. Always follow WhatsApp's Terms of Service and guidelines.
- Do not use this software for unsolicited bulk messaging or spam.
- Never share your `auth/` directory or `.env` credentials with anyone.

---

**KHAN MD**  
*POWERED BY MOAZZAM*
