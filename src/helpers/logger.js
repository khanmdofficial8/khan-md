const chalk = require('chalk');

const getTimestamp = () => {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
};

const logger = {
  banner: () => {
    console.log(chalk.cyan(`
╭━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╮
┃              KHAN MD BOT                ┃
┃          POWERED BY MOAZZAM             ┃
┃     Professional Multi-Device Engine    ┃
╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯
`));
  },

  info: (msg) => {
    console.log(
      chalk.gray(`[${getTimestamp()}] `) +
      chalk.cyan.bold('[KHAN MD BOT] ') +
      chalk.blue('[INFO] ') +
      msg
    );
  },

  success: (msg) => {
    console.log(
      chalk.gray(`[${getTimestamp()}] `) +
      chalk.cyan.bold('[KHAN MD BOT] ') +
      chalk.green('[SUCCESS] ') +
      msg
    );
  },

  warn: (msg) => {
    console.log(
      chalk.gray(`[${getTimestamp()}] `) +
      chalk.cyan.bold('[KHAN MD BOT] ') +
      chalk.yellow('[WARN] ') +
      msg
    );
  },

  error: (msg, err = null) => {
    console.error(
      chalk.gray(`[${getTimestamp()}] `) +
      chalk.cyan.bold('[KHAN MD BOT] ') +
      chalk.red('[ERROR] ') +
      msg
    );
    if (err && err.stack) {
      console.error(chalk.red(err.stack));
    }
  },

  cmd: (cmdName, sender, isGroup = false) => {
    const target = isGroup ? chalk.magenta('Group') : chalk.yellow('Private');
    console.log(
      chalk.gray(`[${getTimestamp()}] `) +
      chalk.cyan.bold('[KHAN MD BOT] ') +
      chalk.green('[COMMAND] ') +
      chalk.bold(`.${cmdName}`) +
      chalk.gray(` from `) +
      chalk.cyan(sender) +
      chalk.gray(` (${target})`)
    );
  },

  debug: (msg) => {
    if (process.env.DEBUG === 'true') {
      console.log(
        chalk.gray(`[${getTimestamp()}] `) +
        chalk.cyan.bold('[KHAN MD BOT] ') +
        chalk.magenta('[DEBUG] ') +
        msg
      );
    }
  }
};

module.exports = logger;
