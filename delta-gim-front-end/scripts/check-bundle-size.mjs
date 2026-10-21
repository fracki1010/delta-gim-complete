#!/usr/bin/env node
// Fail the build when any emitted JavaScript chunk exceeds the raw 500 kB
// budget. The check is additive: it reads `dist/assets` and never changes the
// bundle itself.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT_BYTES = 500 * 1024;
const assetsDir = fileURLToPath(new URL('../dist/assets', import.meta.url));

async function listJsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listJsFiles(fullPath)));
    } else if (entry.name.endsWith('.js')) {
      files.push(fullPath);
    }
  }

  return files;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

let files;
try {
  files = await listJsFiles(assetsDir);
} catch {
  console.error(`Bundle size check: no build output at ${assetsDir}. Run \`vite build\` first.`);
  process.exit(1);
}

if (files.length === 0) {
  console.error(`Bundle size check: no JavaScript chunks found in ${assetsDir}.`);
  process.exit(1);
}

const measured = await Promise.all(
  files.map(async (file) => ({ file: path.basename(file), bytes: (await stat(file)).size })),
);
measured.sort((a, b) => b.bytes - a.bytes);

const oversized = measured.filter((chunk) => chunk.bytes > LIMIT_BYTES);

for (const chunk of measured) {
  const marker = chunk.bytes > LIMIT_BYTES ? 'FAIL' : 'ok';
  console.log(`${marker.padEnd(5)} ${formatKb(chunk.bytes).padStart(10)}  ${chunk.file}`);
}

if (oversized.length > 0) {
  console.error(
    `\nBundle size check failed: ${oversized.length} chunk(s) exceed the 500 kB raw budget.`,
  );
  console.error('Split the offending module or move it behind a lazy route boundary.');
  process.exit(1);
}

console.log(`\nBundle size check passed: every chunk is at or under 500 kB.`);
