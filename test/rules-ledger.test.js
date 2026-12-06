import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every rule in AGENTS.md ends with what enforces it: [enforced: <file>, ...] naming
// a file in this repo, or [judgment] when nothing does (claude-kit's correct skill).
const root = fileURLToPath(new URL('..', import.meta.url));
const TAG = /\[(judgment|enforced: ([^\]]+))\]$/;
const FIX = 'end the rule with [enforced: <check file>] or [judgment] (the correct skill, "Keep the ledger")';

function repoFiles(dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (['.git', 'node_modules', 'scratch', 'private'].includes(e.name)) return [];
    return e.isDirectory() ? repoFiles(join(dir, e.name)) : [e.name];
  });
}

// Each "- " bullet, joined with the indented lines it wraps onto, and the line it starts on.
function rules(text) {
  const found = [];
  text.split('\n').forEach((line, i) => {
    if (line.startsWith('- ')) found.push([i + 1, line.trimEnd()]);
    else if (found.length && line.startsWith('  ') && line.trim()) found.at(-1)[1] += ` ${line.trim()}`;
  });
  return found;
}

function problems(text, names, file = 'AGENTS.md') {
  const out = [];
  for (const [n, rule] of rules(text)) {
    const m = rule.match(TAG);
    if (!m) out.push(`${file}:${n}: ${FIX}`);
    else if (m[2]) {
      for (const f of m[2].split(',').map((s) => s.trim())) {
        if (!names.has(f)) out.push(`${file}:${n}: no file named ${f} in the repo; name the check that enforces the rule`);
      }
    }
  }
  return out;
}

test('every AGENTS.md rule names what enforces it', () => {
  const text = readFileSync(join(root, 'AGENTS.md'), 'utf8');
  assert.deepEqual(problems(text, new Set(repoFiles())), []);
});

test('an untagged rule, a missing check file and a wrapped untagged rule fail with the fix', () => {
  const planted = '- Always do the thing.\n- Use the tool. [enforced: no-such-check.js]\n- Fine. [judgment]\n- A long rule\n  that wraps.\n';
  assert.deepEqual(problems(planted, new Set(['check.js'])), [
    `AGENTS.md:1: ${FIX}`,
    'AGENTS.md:2: no file named no-such-check.js in the repo; name the check that enforces the rule',
    `AGENTS.md:4: ${FIX}`,
  ]);
});
