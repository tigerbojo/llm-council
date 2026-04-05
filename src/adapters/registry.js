import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { BaseAdapter } from './base.js';
import { loadParser } from '../parsers/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export class AdapterRegistry {
  constructor() {
    this.adapters = new Map();
  }

  loadFromFile(configPath) {
    const fullPath = resolve(configPath);
    const raw = readFileSync(fullPath, 'utf-8');
    const config = JSON.parse(raw);

    for (const entry of config.adapters) {
      const parser = loadParser(entry.parser || 'raw');
      const adapter = new BaseAdapter(entry, parser);
      this.adapters.set(entry.id, adapter);
    }

    return this;
  }

  get(id) {
    return this.adapters.get(id);
  }

  getEnabled() {
    return [...this.adapters.values()].filter(a => a.enabled);
  }

  getAll() {
    return [...this.adapters.values()];
  }

  async checkAvailability() {
    const results = {};
    for (const adapter of this.adapters.values()) {
      results[adapter.id] = await adapter.check();
    }
    return results;
  }

  killAll() {
    for (const adapter of this.adapters.values()) {
      adapter.kill();
    }
  }
}
