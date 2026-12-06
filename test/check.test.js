import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verdict, gitPrepare } from '../tools/check.js';

const summary = ({ tests = 3, fail = 0, skipped = 0 } = {}) =>
  ['ok 1 - a', `# tests ${tests}`, `# pass ${tests - fail - skipped}`, `# fail ${fail}`, `# skipped ${skipped}`];

test('a clean run is accepted', () => {
  assert.deepEqual(verdict({ code: 0, lines: summary() }), []);
  assert.deepEqual(verdict({ code: 0, lines: summary(), tests: 3 }), []);
});

test('a failing, skipped, crashed or miscounted run is refused, naming the fix', () => {
  assert.match(verdict({ code: 1, lines: summary({ fail: 1 }) }).join('\n'), /fix the failing tests/);
  assert.match(verdict({ code: 0, lines: summary({ skipped: 1 }) }).join('\n'), /a skipped test is not a pass/);
  // A runner that dies before its summary must not read as a pass.
  assert.equal(verdict({ code: 0, lines: [] }).length, 2);
  assert.match(verdict({ code: 0, lines: summary({ tests: 2 }), tests: 3 }).join('\n'), /expected "# tests 3", got # tests 2/);
});

test('a "# fail 10" line is not read as "# fail 0"', () => {
  assert.equal(verdict({ code: 0, lines: summary({ tests: 20, fail: 10 }) }).length, 1);
});

// A throwaway repo with a bare origin; the pin is the branch's commit there.
function scratchRepos() {
  const dir = mkdtempSync(join(tmpdir(), 'strapped-check-'));
  const run = (cwd, ...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  run(dir, 'init', '-q', '--bare', origin);
  run(dir, 'clone', '-q', origin, work);
  writeFileSync(join(work, 'a.txt'), 'one\n');
  run(work, 'add', 'a.txt');
  run(work, 'commit', '-q', '-m', 'one');
  run(work, 'push', '-q', 'origin', 'HEAD:refs/heads/feature');
  const pin = run(work, 'rev-parse', 'HEAD');
  return { dir, work, pin, run };
}

test('gitPrepare switches to the pinned branch, and refuses a moved branch or a dirty tree', (t) => {
  const { dir, work, pin, run } = scratchRepos();
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  assert.deepEqual(gitPrepare({ root: work, branch: 'feature', pin }), []);
  assert.equal(run(work, 'rev-parse', '--abbrev-ref', 'HEAD'), 'feature');

  assert.match(gitPrepare({ root: work, branch: 'feature', pin: 'f'.repeat(40) }).join('\n'), /the branch moved, ask Claude for a new block/);

  writeFileSync(join(work, 'a.txt'), 'edited\n');
  assert.match(gitPrepare({ root: work, branch: 'feature', pin }).join('\n'), /working tree has changes/);

  assert.match(gitPrepare({ root: work, branch: 'no-such-branch', pin }).join('\n'), /git fetch origin no-such-branch failed/);
});
