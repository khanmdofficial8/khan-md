const process = require('process');
const config = require('../config/config');
const { formatUptime, getFormattedDate, getFormattedTime } = require('../helpers/formatters');

class MenuGenerator {
  /**
   * Formats a command entry cleanly without extra usage descriptions
   */
  formatCommandLine(cmd) {
    if (!cmd) return '';
    const prefix = config.prefix;
    if (cmd.name === 'simdata') {
      return `${prefix}simdata <number>`;
    }
    return `${prefix}${cmd.name}`;
  }

  /**
   * Generates the Menu Categories Directory (.menu)
   * Displays ONLY the 9 available menu categories without listing individual commands
   */
  generateMainMenu(pluginLoader) {
    const uptimeStr = formatUptime(process.uptime());
    const totalCmds = pluginLoader.getAllCommands().length;
    const dateStr = getFormattedDate();
    const timeStr = getFormattedTime();

    // 1. Master Identity Card
    let text = `╭━━━〔 ${config.botName} 〕━━━╮\n`;
    text += `┃ 👑 *Developer:* ${config.developerName}\n`;
    text += `┃ 🤖 *Bot:* ${config.botName}\n`;
    text += `┃ ⚡ *Status:* Online\n`;
    text += `┃ 📦 *Version:* v${config.version}\n`;
    text += `┃ ⏱️ *Uptime:* ${uptimeStr}\n`;
    text += `┃ 📅 *Date:* ${dateStr}\n`;
    text += `┃ ⏰ *Time:* ${timeStr}\n`;
    text += `┃ 🗂️ *Total Commands:* ${totalCmds}\n`;
    text += `┃ 📂 *Categories:* ${config.categories.length}\n`;
    text += `┃ ⚙️ *Prefix:* [ ${config.prefix} ]\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 2. All Menus Category Directory (9 menus only)
    text += `╭━━━〔 ALL MENU 〕━━━╮\n`;
    for (const cat of config.categories) {
      text += `┃ ✦ *${config.prefix}${cat.menuCmd}*\n`;
    }
    text += `╰━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 3. Footer
    text += `💡 *Tip:* Use *${config.prefix}allmenu* to view all commands, or *${config.prefix}help <command>* for details.\n\n`;
    text += `${config.branding}`;

    return text;
  }

  /**
   * Generates the Complete Command Directory (.allmenu)
   * Displays ALL registered commands organized under their categories
   */
  generateAllMenu(pluginLoader) {
    const uptimeStr = formatUptime(process.uptime());
    const allCommands = pluginLoader.getAllCommands().filter(p => p.enabled !== false);
    const totalCmds = allCommands.length;
    const dateStr = getFormattedDate();
    const timeStr = getFormattedTime();

    // 1. Master Identity Card
    let text = `╭━━━〔 ${config.botName} 〕━━━╮\n`;
    text += `┃ 👑 *Developer:* ${config.developerName}\n`;
    text += `┃ 🤖 *Bot:* ${config.botName}\n`;
    text += `┃ ⚡ *Status:* Online\n`;
    text += `┃ 📦 *Version:* v${config.version}\n`;
    text += `┃ ⏱️ *Uptime:* ${uptimeStr}\n`;
    text += `┃ 📅 *Date:* ${dateStr}\n`;
    text += `┃ ⏰ *Time:* ${timeStr}\n`;
    text += `┃ 🗂️ *Total Commands:* ${totalCmds}\n`;
    text += `┃ 📂 *Categories:* ${config.categories.length}\n`;
    text += `┃ ⚙️ *Prefix:* [ ${config.prefix} ]\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // Track displayed command names to prevent duplicates
    const displayed = new Set();

    // 2. Render all 9 configured categories
    for (const cat of config.categories) {
      const catCmds = allCommands.filter(p => {
        if (p.category === cat.id) return true;
        if (Array.isArray(p.crossCategories) && p.crossCategories.includes(cat.id)) return true;
        return false;
      });

      const uniqueMap = new Map();
      for (const c of catCmds) {
        if (!uniqueMap.has(c.name)) {
          uniqueMap.set(c.name, c);
        }
      }
      const sortedCmds = [...uniqueMap.values()]
        .filter(c => c.name !== cat.menuCmd)
        .sort((a, b) => a.name.localeCompare(b.name));
      displayed.add(cat.menuCmd);

      text += `╭━━━〔 ${cat.icon} ${cat.name.toUpperCase()} 〕━━━╮\n`;
      if (sortedCmds.length === 0) {
        text += `┃ _Currently no commands added._\n`;
      } else {
        for (const cmd of sortedCmds) {
          displayed.add(cmd.name);
          text += `┃ ✦ *${this.formatCommandLine(cmd)}*\n`;
        }
        if (cat.id === 'cyber') {
          text += `┃\n`;
          text += `┃ 💻 *REAL LINK ANALYTICS*\n`;
        }
      }
      text += `╰━━━━━━━━━━━━━━━━━━━━╯\n\n`;
    }

    // 3. Render remaining registered commands (e.g. 'info' category: .menu, .allmenu, .help, .ping, etc.)
    const remainingCmds = allCommands
      .filter(c => !displayed.has(c.name))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (remainingCmds.length > 0) {
      const uniqueRemaining = new Map();
      for (const c of remainingCmds) {
        if (!uniqueRemaining.has(c.name)) {
          uniqueRemaining.set(c.name, c);
        }
      }
      text += `╭━━━〔 ℹ️ INFO & SYSTEM 〕━━━╮\n`;
      for (const cmd of uniqueRemaining.values()) {
        displayed.add(cmd.name);
        text += `┃ ✦ *${this.formatCommandLine(cmd)}*\n`;
      }
      text += `╰━━━━━━━━━━━━━━━━━━━━╯\n\n`;
    }

    // 4. Footer
    text += `💡 *Tip:* Use *${config.prefix}help <command>* for details.\n\n`;
    text += `${config.branding}`;

    return text;
  }

  /**
   * Generates the Automation Menu with grouped Ghost Mode / Status Automation sections
   */
  generateAutomationMenu(pluginLoader) {
    const cat = config.categories.find(c => c.id === 'automation') || {
      id: 'automation',
      name: 'Automation',
      icon: '⚙️',
      menuCmd: 'automenu'
    };

    const uptimeStr = formatUptime(process.uptime());
    const dateStr = getFormattedDate();
    const timeStr = getFormattedTime();
    const prefix = config.prefix;

    const automationCmds = pluginLoader.getAllCommands()
      .filter(p => p.enabled !== false && p.category === 'automation' && p.name !== cat.menuCmd);
    const totalCmds = [...new Set([...automationCmds.map(c => c.name), 'autoreact'])].length;

    // 1. Identity Header Card
    let text = `╭━━━〔 ${config.botName} 〕━━━╮\n`;
    text += `┃ 👑 *Developer:* ${config.developerName}\n`;
    text += `┃ 🤖 *Bot:* ${config.botName}\n`;
    text += `┃ ⚡ *Status:* Online\n`;
    text += `┃ 📦 *Version:* v${config.version}\n`;
    text += `┃ ⏱️ *Uptime:* ${uptimeStr}\n`;
    text += `┃ 📅 *Date:* ${dateStr}\n`;
    text += `┃ ⏰ *Time:* ${timeStr}\n`;
    text += `┃ 🗂️ *Total Commands:* ${totalCmds}\n`;
    text += `┃ 📂 *Category:* ${cat.name.toUpperCase()}\n`;
    text += `┃ ⚙️ *Prefix:* [ ${prefix} ]\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 2. Status Automation Group
    const statusLines = [
      'autostatus all',
      'autostatus on',
      'autostatus off',
      'autoview on/off',
      'statuslike on/off',
      'statussave on/off',
      'statusreact <emoji>',
      'statusreply <text>'
    ];
    text += `╭━━━〔 👁️ STATUS AUTOMATION 〕━━━╮\n`;
    for (const line of statusLines) text += `┃ ✦ ${prefix}${line}\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 3. Auto React Group
    const reactLines = [
      'autoreact on',
      'autoreact off',
      'autoreact status'
    ];
    text += `╭━━━〔 🎭 AUTO REACT 〕━━━╮\n`;
    for (const line of reactLines) text += `┃ ✦ ${prefix}${line}\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 4. Auto Typing Group
    const typingLines = [
      'autotyping on',
      'autotyping off',
      'autotyping status'
    ];
    text += `╭━━━〔 💬 AUTO TYPING 〕━━━╮\n`;
    for (const line of typingLines) text += `┃ ✦ ${prefix}${line}\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 5. Auto Recording Group
    const recordingLines = [
      'autorecording on',
      'autorecording off',
      'autorecording status'
    ];
    text += `╭━━━〔 🎙️ AUTO RECORDING 〕━━━╮\n`;
    for (const line of recordingLines) text += `┃ ✦ ${prefix}${line}\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 6. Any additional automation commands added later
    const grouped = new Set([
      cat.menuCmd,
      'autoreact',
      'autotyping',
      'autorecording',
      ...statusLines.map(l => l.split(' ')[0])
    ]);
    const extras = [...new Set(automationCmds.map(c => c.name))]
      .filter(name => !grouped.has(name))
      .sort();

    if (extras.length > 0) {
      text += `╭━━━〔 ⚙️ OTHER AUTOMATION 〕━━━╮\n`;
      for (const name of extras) text += `┃ ✦ ${prefix}${name}\n`;
      text += `╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯\n\n`;
    }

    // 5. Footer
    text += `💡 *Tip:* Use *${prefix}help <command>* for details.\n\n`;
    text += `${config.branding}`;

    return text;
  }

  /**
   * Generates an individual Category Menu
   */
  generateCategoryMenu(categoryKey, pluginLoader) {
    const cat = config.categories.find(c => c.id === categoryKey) || {
      id: categoryKey,
      name: categoryKey.toUpperCase(),
      icon: '📁',
      menuCmd: `${categoryKey}menu`
    };

    const uptimeStr = formatUptime(process.uptime());
    const dateStr = getFormattedDate();
    const timeStr = getFormattedTime();

    // Filter plugins belonging to this category
    const catCmds = pluginLoader.getAllCommands().filter(p => {
      if (p.enabled === false) return false;
      if (p.category === categoryKey) return true;
      if (Array.isArray(p.crossCategories) && p.crossCategories.includes(categoryKey)) return true;
      return false;
    });

    const uniqueNames = [...new Set(catCmds.map(c => c.name))]
      .filter(name => name !== cat.menuCmd)
      .sort();

    // 1. Category Header Card
    let text = `╭━━━〔 ${config.botName} 〕━━━╮\n`;
    text += `┃ 👑 *Developer:* ${config.developerName}\n`;
    text += `┃ 🤖 *Bot:* ${config.botName}\n`;
    text += `┃ ⚡ *Status:* Online\n`;
    text += `┃ 📦 *Version:* v${config.version}\n`;
    text += `┃ ⏱️ *Uptime:* ${uptimeStr}\n`;
    text += `┃ 📅 *Date:* ${dateStr}\n`;
    text += `┃ ⏰ *Time:* ${timeStr}\n`;
    text += `┃ 🗂️ *Total Commands:* ${uniqueNames.length}\n`;
    text += `┃ 📂 *Category:* ${cat.name.toUpperCase()}\n`;
    text += `┃ ⚙️ *Prefix:* [ ${config.prefix} ]\n`;
    text += `╰━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 2. Commands Card
    text += `╭━━━〔 ${cat.icon} ${cat.name.toUpperCase()} 〕━━━╮\n`;
    if (uniqueNames.length === 0) {
      text += `┃ _No commands available in this category._\n`;
    } else {
      for (const name of uniqueNames) {
        if (categoryKey === 'utility' && name === 'simdata') continue;
        text += `┃ ✦ *${config.prefix}${name}*\n`;
      }
      if (categoryKey === 'utility') {
        text += `┃ ✦ *${config.prefix}simdata <number>*\n`;
      }
      if (categoryKey === 'cyber') {
        text += `┃\n`;
        text += `┃ 💻 *REAL LINK ANALYTICS*\n`;
      }
    }
    text += `╰━━━━━━━━━━━━━━━━━━━━╯\n\n`;

    // 3. Footer
    text += `💡 *Tip:* Use *${config.prefix}help <command>* for details.\n\n`;
    text += `${config.branding}`;

    return text;
  }
}

const menuGenerator = new MenuGenerator();
module.exports = menuGenerator;
