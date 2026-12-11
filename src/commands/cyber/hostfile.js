/**
 * KHAN MD — Multi-User Website Hosting Command
 * Developer: MOAZZAM
 * Command: .hostfile
 * Category: cyber
 * 
 * Supports 3 convenient hosting methods:
 * 1. Send/reply to an HTML, CSS, JS, or ZIP document with caption .hostfile
 * 2. Type direct code: .hostfile <h1>My Website</h1>
 * 3. Reply to any text message containing code with .hostfile [optional_filename]
 */

const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const hostingService = require('../../services/hostingService');
const logger = require('../../helpers/logger');

module.exports = {
  name: 'hostfile',
  description: 'Upload and host HTML/CSS/JS files, ZIP website, or direct code',
  category: 'cyber',
  aliases: ['host', 'webhost', 'uploadsite', 'sitehost'],
  usage: '.hostfile (Send/reply to a file OR type code directly: .hostfile <h1>Hello</h1>)',
  permission: 'all',
  cooldown: 2,

  async execute({ sock, rawMessage, args, reply, senderNumber, messageInfo }) {
    try {
      const ownerNumber = senderNumber || messageInfo?.senderNumber;

      // Extract quoted context if available
      const contextInfo =
        rawMessage?.message?.extendedTextMessage?.contextInfo ||
        rawMessage?.message?.documentMessage?.contextInfo ||
        rawMessage?.message?.imageMessage?.contextInfo ||
        rawMessage?.message?.videoMessage?.contextInfo;

      const quoted = contextInfo?.quotedMessage;

      // 1. Check if Document file is present (direct or quoted)
      let docMsg = null;
      if (rawMessage?.message?.documentMessage) {
        docMsg = rawMessage.message.documentMessage;
      } else if (rawMessage?.message?.documentWithCaptionMessage?.message?.documentMessage) {
        docMsg = rawMessage.message.documentWithCaptionMessage.message.documentMessage;
      } else if (quoted?.documentMessage) {
        docMsg = quoted.documentMessage;
      } else if (quoted?.documentWithCaptionMessage?.message?.documentMessage) {
        docMsg = quoted.documentWithCaptionMessage.message.documentMessage;
      }

      let fileBuffer = null;
      let filename = 'index.html';

      // Method A: Document File Download
      if (docMsg) {
        filename = docMsg.fileName || 'index.html';
        try {
          const stream = await downloadContentFromMessage(docMsg, 'document');
          const chunks = [];
          for await (const chunk of stream) {
            chunks.push(chunk);
          }
          fileBuffer = Buffer.concat(chunks);
        } catch (downloadErr) {
          logger.error(`[hostfile] Failed to download document: ${downloadErr.message}`);
          return await reply(`❌ *ERROR:* Failed to download uploaded file from WhatsApp: ${downloadErr.message}`);
        }
      }

      // Method B: Direct Code in Command Arguments or Quoted Text Message
      if (!fileBuffer) {
        const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text || '';
        let rawCode = '';
        let specifiedFilename = '';

        if (args && args.length > 0) {
          // Check if first argument is a filename (e.g. style.css, index.html, script.js)
          const firstToken = args[0].toLowerCase().trim();
          if (/^[a-zA-Z0-9_\-\.]+\.(html|htm|css|js)$/i.test(firstToken)) {
            specifiedFilename = firstToken;
            rawCode = args.slice(1).join(' ').trim();
          } else {
            rawCode = args.join(' ').trim();
          }
        }

        // If no code in args but replied to a text message, use quoted text
        if (!rawCode && quotedText) {
          rawCode = quotedText.trim();
        }

        if (rawCode) {
          // Determine filename
          if (specifiedFilename) {
            filename = specifiedFilename;
          } else {
            // Intelligent format detection
            const trimmed = rawCode.trim();
            if (trimmed.includes('<') && (trimmed.includes('>') || trimmed.includes('</'))) {
              filename = 'index.html';
            } else if ((trimmed.includes('{') && trimmed.includes('}') && (trimmed.includes(':') || trimmed.includes('color') || trimmed.includes('margin'))) && !trimmed.includes('<')) {
              filename = 'style.css';
            } else if ((trimmed.includes('function') || trimmed.includes('console.log') || trimmed.includes('alert(') || trimmed.includes('const ') || trimmed.includes('let ')) && !trimmed.includes('<')) {
              filename = 'script.js';
            } else {
              filename = 'index.html';
            }
          }

          // If HTML and missing <html> boilerplate, wrap safely
          let finalCode = rawCode;
          if (filename.endsWith('.html') || filename.endsWith('.htm')) {
            const lower = rawCode.toLowerCase();
            if (!lower.includes('<html') && !lower.includes('<!doctype')) {
              finalCode = [
                '<!DOCTYPE html>',
                '<html lang="en">',
                '<head>',
                '  <meta charset="UTF-8">',
                '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
                '  <title>KHAN MD Hosted Website</title>',
                '  <style>',
                '    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 20px; line-height: 1.6; }',
                '  </style>',
                '</head>',
                '<body>',
                rawCode,
                '</body>',
                '</html>'
              ].join('\n');
            }
          }

          fileBuffer = Buffer.from(finalCode, 'utf8');
        }
      }

      // If still no file or code received, send usage card
      if (!fileBuffer || fileBuffer.length === 0) {
        return await reply(hostingService.formatUsageCard());
      }

      // Send processing notice
      await reply('⏳ *KHAN MD EDGE:* Validating and deploying website to Cloudflare Workers...');

      // Process and Deploy
      const result = await hostingService.hostWebsite(ownerNumber, fileBuffer, filename);
      if (!result.success) {
        return await reply(`❌ *HOSTING FAILED:*\n\n${result.error}`);
      }

      // Deliver Success Response
      const successCard = hostingService.formatHostingSuccessCard(result.data);
      return await reply(successCard);

    } catch (err) {
      logger.error(`[hostfile] Unexpected error: ${err.message}`, err);
      return await reply(`❌ *ERROR:* An unexpected error occurred during hosting deployment: ${err.message}`);
    }
  }
};
