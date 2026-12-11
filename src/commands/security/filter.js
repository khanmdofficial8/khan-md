const { formatCard, formatError } = require('../../helpers/formatters');
const db = require('../../database/index');

module.exports = {
  name: 'filter',
  description: 'Add, remove, or view custom blacklisted words for the group',
  category: 'security',
  isGroupOnly: true,
  aliases: ['wordfilter', 'blacklist'],
  usage: '.filter add [word] | .filter del [word] | .filter list',
  permission: 'admin',
  cooldown: 3,

  async execute({ args, from, reply }) {
    const action = args[0]?.toLowerCase();
    const word = args.slice(1).join(' ').toLowerCase().trim();

    const group = db.getGroup(from);
    if (!group.filterWords) group.filterWords = [];

    if (action === 'add') {
      if (!word) return await reply(formatError('Specify a word to blacklist.\nExample: *.filter add spammer*'));
      if (group.filterWords.includes(word)) {
        return await reply(formatError(`Word "${word}" is already on the blacklist.`));
      }
      db.updateGroup(from, g => {
        g.filterWords.push(word);
      });
      return await reply(formatCard('FILTER UPDATED', [`🚫 Added to blacklist: *"${word}"*`]));
    } else if (action === 'del' || action === 'remove') {
      if (!word) return await reply(formatError('Specify a word to remove.\nExample: *.filter del spammer*'));
      db.updateGroup(from, g => {
        g.filterWords = g.filterWords.filter(w => w !== word);
      });
      return await reply(formatCard('FILTER UPDATED', [`✅ Removed from blacklist: *"${word}"*`]));
    } else {
      // List
      const lines = [
        `📋 *ACTIVE BLACKLISTED WORDS:*`,
        ''
      ];
      if (group.filterWords.length === 0) {
        lines.push('No custom blacklisted words yet. Add one with *.filter add <word>*');
      } else {
        group.filterWords.forEach((w, i) => lines.push(`${i + 1}. *${w}*`));
      }
      return await reply(formatCard('PROFANITY BLACKLIST', lines));
    }
  }
};
