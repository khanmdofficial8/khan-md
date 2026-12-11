/**
 * KHAN MD — Welcome Message & Picture Editor Command
 * Developer: MOAZZAM
 * Command: .welcomeedit
 * Category: security
 *
 * Allows group admins and bot owners to customize:
 * - Welcome message text (supports @mamber / @member / @user mention placeholders)
 * - Welcome image (by sending an image with caption or replying to an image)
 * - Both image and message together in one command
 * - Resetting back to the default welcome configuration
 */

const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { formatCard, formatError } = require('../../helpers/formatters');
const welcomeService = require('../../services/welcomeService');
const db = require('../../database/index');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'welcomeedit',
  description: 'Edit group/global welcome message text and welcome picture',
  category: 'security',
  aliases: ['editwelcome', 'setwelcome', 'welcomepic', 'welcomeset'],
  usage: '.welcomeedit <new message | reset> (or send/reply to an image)',
  permission: 'admin',
  cooldown: 3,

  async execute({ sock, rawMessage, args, text, from, reply, isGroup, isSenderOwner, isPairedAccount, config }) {
    try {
      const isOwner = Boolean(isSenderOwner || isPairedAccount);
      const isGlobal = !isGroup && isOwner;

      // 1. Check for image in current message or quoted message
      let imageMsg = null;
      if (rawMessage?.message?.imageMessage) {
        imageMsg = rawMessage.message.imageMessage;
      } else {
        const contextInfo =
          rawMessage?.message?.extendedTextMessage?.contextInfo ||
          rawMessage?.message?.imageMessage?.contextInfo ||
          rawMessage?.message?.documentMessage?.contextInfo;

        const quoted = contextInfo?.quotedMessage;
        if (quoted) {
          let target = quoted;
          if (target.ephemeralMessage?.message) target = target.ephemeralMessage.message;
          if (target.viewOnceMessage?.message) target = target.viewOnceMessage.message;
          if (target.viewOnceMessageV2?.message) target = target.viewOnceMessageV2.message;

          if (target.imageMessage) {
            imageMsg = target.imageMessage;
          }
        }
      }

      // Extract raw multiline message text after command prefix
      const rawBody =
        rawMessage?.message?.conversation ||
        rawMessage?.message?.extendedTextMessage?.text ||
        rawMessage?.message?.imageMessage?.caption ||
        '';
      let customText = '';
      const prefix = config.prefix || '.';
      const firstSpaceIdx = rawBody.trim().search(/\s/);
      if (firstSpaceIdx !== -1) {
        customText = rawBody.trim().slice(firstSpaceIdx).trim();
      } else if (text) {
        customText = text.trim();
      }

      const subCmd = args[0]?.toLowerCase().trim();

      // 2. Subcommand: reset
      if (subCmd === 'reset' || subCmd === 'default') {
        welcomeService.resetWelcome(isGroup ? from : null, isGlobal);
        return await reply(
          formatCard('WELCOME RESET', [
            `✅ *Scope:* ${isGlobal ? 'Global Default' : 'This Group'}`,
            '🔄 *Welcome Message & Picture:* Reset to Default',
            '',
            '💡 *Default Message:*',
            welcomeService.getDefaultWelcomeMessage()
          ])
        );
      }

      // 3. If neither image nor text provided -> show current config & usage guide
      if (!imageMsg && !customText) {
        const group = isGroup ? db.getGroup(from) : null;
        const settings = db.getSettings ? db.getSettings() : {};
        const activeMsg =
          (group && group.welcomeMsg) ||
          (settings && settings.welcomeMsg) ||
          welcomeService.getDefaultWelcomeMessage();

        const lines = [
          `📌 *Scope:* ${isGlobal ? 'Global Default' : 'This Group'}`,
          `🖼️ *Welcome Picture:* ${welcomeService.getWelcomeImageBuffer(isGroup ? from : null) ? 'Configured ✅' : 'None ❌'}`,
          '',
          '📝 *Current Welcome Message:*',
          activeMsg,
          '',
          '💡 *How to Edit:*',
          `• *${prefix}welcomeedit <message>* — Change welcome text`,
          `• Send/Reply to a photo with *${prefix}welcomeedit* — Change welcome pic`,
          `• Send/Reply to a photo with *${prefix}welcomeedit <message>* — Change both`,
          `• *${prefix}welcomeedit reset* — Restore default`,
          '',
          '🔖 *Mention Tag:* Use *@mamber* or *@member* in your message to tag new members.'
        ];
        return await reply(formatCard('WELCOME EDITOR', lines));
      }

      let picUpdated = false;
      let msgUpdated = false;

      // 4. Process Welcome Image update if provided
      if (imageMsg) {
        try {
          const stream = await downloadContentFromMessage(imageMsg, 'image');
          const chunks = [];
          for await (const chunk of stream) {
            chunks.push(chunk);
          }
          const imgBuffer = Buffer.concat(chunks);
          welcomeService.setWelcomeImage(isGroup ? from : null, imgBuffer, isGlobal);
          picUpdated = true;
        } catch (imgErr) {
          logger.error(`[welcomeedit] Image download failed: ${imgErr.message}`);
          return await reply(formatError(`Failed to save welcome picture: ${imgErr.message}`));
        }
      }

      // 5. Process Welcome Message update if provided (ignore lone "pic"/"image" keyword when an image is attached)
      if (customText && !(imageMsg && /^(pic|photo|image|img)$/i.test(customText.trim()))) {
        welcomeService.setWelcomeMessage(isGroup ? from : null, customText, isGlobal);
        msgUpdated = true;
      }

      const resultLines = [
        `✅ *Scope:* ${isGlobal ? 'Global Default' : 'This Group'}`,
        `🖼️ *Welcome Picture:* ${picUpdated ? 'Updated ✅' : 'Unchanged'}`,
        `📝 *Welcome Message:* ${msgUpdated ? 'Updated ✅' : 'Unchanged'}`
      ];

      if (msgUpdated) {
        resultLines.push('', '📄 *New Welcome Caption:*', customText);
      }

      return await reply(formatCard('WELCOME UPDATED', resultLines));
    } catch (err) {
      logger.error(`[welcomeedit] Error: ${err.message}`, err);
      return await reply(formatError(`Failed to update welcome settings: ${err.message}`));
    }
  }
};
