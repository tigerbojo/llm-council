import { rawParser } from './raw.js';
import { codexJsonlParser } from './codex-jsonl.js';

const parsers = {
  raw: rawParser,
  'codex-jsonl': codexJsonlParser,
};

export function loadParser(name) {
  const parser = parsers[name];
  if (!parser) {
    throw new Error(`Unknown parser: ${name}. Available: ${Object.keys(parsers).join(', ')}`);
  }
  return parser;
}
