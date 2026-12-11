const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const logger = require('../helpers/logger');

class PluginLoader {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
    this.categories = new Set();
    this.commandsDir = config.commandsDir;
  }

  /**
   * Recursively discovers all .js plugin files in directory
   */
  getPluginFiles(dir) {
    let files = [];
    if (!fs.existsSync(dir)) {
      return files;
    }

    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        files = files.concat(this.getPluginFiles(fullPath));
      } else if (item.isFile() && item.name.endsWith('.js')) {
        files.push(fullPath);
      }
    }
    return files;
  }

  /**
   * Registers a single plugin
   */
  registerPlugin(filePath) {
    try {
      // Invalidate require cache to allow hot reloading
      delete require.cache[require.resolve(filePath)];
      const plugin = require(filePath);

      // Validate plugin structure
      if (!plugin || typeof plugin !== 'object') {
        logger.warn(`Skipping invalid plugin file: ${filePath}`);
        return null;
      }

      if (!plugin.name || typeof plugin.name !== 'string') {
        logger.warn(`Plugin in ${filePath} is missing 'name' attribute.`);
        return null;
      }

      if (typeof plugin.execute !== 'function') {
        logger.warn(`Plugin '${plugin.name}' is missing an 'execute' function.`);
        return null;
      }

      const name = plugin.name.toLowerCase().trim();

      // Check if command is disabled
      if (plugin.enabled === false) {
        logger.info(`Plugin '${name}' is disabled.`);
        return null;
      }

      // Check duplicate primary command
      if (this.commands.has(name)) {
        logger.warn(`Duplicate command '${name}' detected in ${filePath}. Skipping.`);
        return null;
      }

      // Fallback category from folder name if not provided
      const parentDir = path.basename(path.dirname(filePath));
      const category = (plugin.category || parentDir || 'utility').toLowerCase().trim();

      const normalizedPlugin = {
        name,
        description: plugin.description || 'No description provided.',
        category,
        crossCategories: Array.isArray(plugin.crossCategories)
          ? plugin.crossCategories.map((c) => String(c).toLowerCase().trim())
          : [],
        usage: plugin.usage || `${config.prefix}${name}`,
        aliases: Array.isArray(plugin.aliases) ? plugin.aliases.map(a => a.toLowerCase().trim()) : [],
        permission: plugin.permission || 'all', // 'all', 'owner', 'admin', 'botAdmin'
        isGroupOnly: Boolean(plugin.isGroupOnly),
        isPrivateOnly: Boolean(plugin.isPrivateOnly),
        cooldown: typeof plugin.cooldown === 'number' ? plugin.cooldown : config.commandCooldown,
        enabled: true,
        filePath,
        execute: plugin.execute
      };

      // Register primary command
      this.commands.set(name, normalizedPlugin);
      this.categories.add(category);

      // Register aliases with collision check
      for (const alias of normalizedPlugin.aliases) {
        if (this.commands.has(alias) || this.aliases.has(alias)) {
          logger.warn(`Duplicate alias '${alias}' for command '${name}' in ${filePath}. Ignoring alias.`);
          continue;
        }
        this.aliases.set(alias, name);
      }

      return normalizedPlugin;
    } catch (err) {
      logger.error(`Failed to load plugin from ${filePath}: ${err.message}`, err);
      return null;
    }
  }

  /**
   * Loads all plugins from the commands directory
   */
  loadAll() {
    this.commands.clear();
    this.aliases.clear();
    this.categories.clear();

    const files = this.getPluginFiles(this.commandsDir);
    logger.info(`Discovered ${files.length} plugin file(s) in ${this.commandsDir}`);

    let loadedCount = 0;
    for (const file of files) {
      const registered = this.registerPlugin(file);
      if (registered) loadedCount++;
    }

    logger.success(`Successfully registered ${loadedCount} command(s) with ${this.aliases.size} alias(es) across ${this.categories.size} categories.`);
    return {
      commandCount: this.commands.size,
      aliasCount: this.aliases.size,
      categories: Array.from(this.categories)
    };
  }

  /**
   * Retrieves a command by name or alias
   */
  getCommand(cmdName) {
    if (!cmdName) return null;
    const lower = cmdName.toLowerCase().trim();
    if (this.commands.has(lower)) {
      return this.commands.get(lower);
    }
    if (this.aliases.has(lower)) {
      const primaryName = this.aliases.get(lower);
      return this.commands.get(primaryName);
    }
    return null;
  }

  /**
   * Returns all registered commands as an array
   */
  getAllCommands() {
    return Array.from(this.commands.values());
  }

  /**
   * Returns commands grouped by category
   */
  getCommandsByCategory() {
    const grouped = {};
    for (const cmd of this.commands.values()) {
      if (!grouped[cmd.category]) {
        grouped[cmd.category] = [];
      }
      grouped[cmd.category].push(cmd);
    }
    return grouped;
  }
}

// Export singleton instance
module.exports = new PluginLoader();
