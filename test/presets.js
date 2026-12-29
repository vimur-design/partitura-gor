import { readFileSync } from 'node:fs';
import { parseGrove } from '../src/grove-file.js';

export function loadPreset(name) {
  const directory = name === 'current' ? '../groves' : './fixtures';
  const url = new URL(directory + '/' + name + '.grove.json', import.meta.url);
  return parseGrove(readFileSync(url, 'utf8'));
}
