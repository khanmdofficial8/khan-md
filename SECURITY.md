# KHAN MD — SECURITY POLICY & GUIDELINES
### POWERED BY MOAZZAM

## 🛡️ Security Best Practices
1. **Never Commit Secrets:**
   - The `.env` file and `auth/` directory are excluded via `.gitignore`.
   - Never share your session credentials or QR code screenshots with untrusted third parties.
2. **Access Control:**
   - Owner-only commands (`.restart`, `.shutdown`, `.broadcast`, etc.) are restricted strictly to configured owners in `.env`.
   - Connected bot account (`sock.user.id`) is automatically recognized as an owner for seamless self-management.
3. **Anti-Spam & Rate Limiting:**
   - Built-in command cooldowns prevent bot abuse and server rate limits.
   - Group protection filters spam, flood, and unauthorized links.
4. **WhatsApp Compliance:**
   - Baileys is an unofficial WhatsApp Web library. Use the bot responsibly.
   - Do not perform unsolicited bulk messaging or spam.
