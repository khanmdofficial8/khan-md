const config = require('../config/config');

/**
 * Format uptime into human-readable string (days, hours, minutes, seconds)
 */
const formatUptime = (seconds) => {
  const pad = (s) => (s < 10 ? '0' : '') + s;
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (d > 0) return `${d}d ${h}h ${m}m ${s}s`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
};

/**
 * Format current date string
 */
const getFormattedDate = () => {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};

/**
 * Format current time string
 */
const getFormattedTime = () => {
  return new Date().toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
};

/**
 * Standard branded message card box
 */
const formatCard = (title, lines = []) => {
  let text = `╭━━━〔 ${title || config.botName} 〕━━━╮\n`;
  for (const line of lines) {
    if (!line) {
      text += `┃\n`;
    } else {
      text += `┃ ${line}\n`;
    }
  }
  text += `╰━━━━━━━━━━━━━━━━━━━━╯\n\n`;
  text += `${config.branding}`;
  return text;
};

/**
 * Standard branded error message
 */
const formatError = (errorMessage) => {
  return formatCard('ERROR OCCURRED', [
    `❌ *Error Details:*`,
    `> ${errorMessage}`,
    '',
    `Need help? Try *${config.prefix}help*`
  ]);
};

/**
 * Standard branded permission notice
 */
const formatPermissionNotice = (roleRequired) => {
  return formatCard('ACCESS DENIED', [
    `⚠️ *Permission Required:*`,
    `> Only *${roleRequired}* can execute this command.`
  ]);
};

module.exports = {
  formatUptime,
  getFormattedDate,
  getFormattedTime,
  formatCard,
  formatError,
  formatPermissionNotice
};
