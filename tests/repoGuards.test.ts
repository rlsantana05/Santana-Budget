import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

export const HARDCODED_HOME_PATH_RE = /\/Users\/|C:\\Users\\/i;

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

test('source files under src/, server/, and supabase/ contain no hardcoded machine-local home paths', () => {
  const dirs = ['src', 'server', 'supabase'].map((d) => path.join(REPO_ROOT, d));
  const violations: string[] = [];

  for (const dir of dirs) {
    for (const file of walkFiles(dir)) {
      const content = fs.readFileSync(file, 'utf8');
      if (HARDCODED_HOME_PATH_RE.test(content)) {
        violations.push(path.relative(REPO_ROOT, file));
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Hardcoded machine-local home paths found in: ${violations.join(', ')}`,
  );
});
