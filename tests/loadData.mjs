/**
 * Cross-runtime zero-dependency JSON data pack loader for tests.
 * Works identically in browsers (fetch), Node.js (node:fs/promises),
 * and macOS JavaScriptCore (`jsc -m`, global `read()`).
 */

const DATA_PACKS = ['fiscalCalendar', 'upgrades', 'incidents', 'agents', 'candidates'];

function resolveFilePath(relPath) {
  if (typeof import.meta.url === 'string' && import.meta.url.startsWith('file://')) {
    const base = decodeURIComponent(import.meta.url.slice('file://'.length));
    const dir = base.slice(0, base.lastIndexOf('/'));
    const parts = dir.split('/');
    for (const seg of relPath.split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') {
        parts.pop();
      } else {
        parts.push(seg);
      }
    }
    return parts.join('/');
  }
  return relPath.replace(/^\.\.\//, '');
}

async function readJsonFile(relPath) {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    const url = new URL(relPath, import.meta.url);
    return JSON.parse(await readFile(url, 'utf8'));
  }
  if (typeof globalThis.read === 'function' && typeof window === 'undefined') {
    const path = resolveFilePath(relPath);
    return JSON.parse(globalThis.read(path));
  }
  const url = new URL(relPath, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${relPath} (${res.status})`);
  }
  return res.json();
}

export async function loadTestData() {
  const entries = await Promise.all(
    DATA_PACKS.map(async (name) => [name, await readJsonFile(`../public/src/data/${name}.json`)])
  );
  return Object.fromEntries(entries);
}
