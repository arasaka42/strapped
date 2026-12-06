// The test gate: `node tools/check.js [--root DIR] [--branch B --pin SHA] [--tests N]`.
//
// Contract: exits 0 only when the test run is accepted, and 1 otherwise, printing
// one line per step and one line naming the fix for each refusal. A run is accepted
// when `node --test` exits 0 and its TAP summary shows `# fail 0` and `# skipped 0`
// (and `# tests N` when --tests is given), on Node 22 or later.
// With --branch and --pin, first fetches origin's branch, refuses unless it is at the
// pinned commit and the working tree is clean, then switches to it.
// Imports only node: modules, so a block can run a copy of it from outside the repo.
// verdict() and gitPrepare() are exported for tests; running the file directly checks.

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Problems with a TAP run, one message each; empty means accepted.
export function verdict({ code, lines, tests = null }) {
  const has = (s) => lines.includes(s);
  const problems = [];
  if (code !== 0) problems.push(`node --test exited ${code}; fix the failing tests listed above`);
  if (!has('# fail 0')) problems.push('summary lacks "# fail 0"; fix the failing tests listed above');
  if (!has('# skipped 0')) problems.push('summary lacks "# skipped 0"; a skipped test is not a pass: add its missing fixture or remove the skip');
  if (tests !== null && !has(`# tests ${tests}`)) {
    const seen = lines.find((l) => l.startsWith('# tests ')) ?? 'no "# tests" line';
    problems.push(`expected "# tests ${tests}", got ${seen}; ask Claude for a block pinned to the right count`);
  }
  return problems;
}

function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

// Fetch, pin and switch. Returns problems; empty means the tree is at the pin.
export function gitPrepare({ root, branch, pin }) {
  const fetch = git(root, ['fetch', 'origin', branch]);
  if (fetch.code !== 0) return [`git fetch origin ${branch} failed: ${fetch.err}; check the branch name and the network`];
  const remote = git(root, ['rev-parse', `origin/${branch}`]).out;
  if (remote !== pin) return [`origin/${branch} is ${remote}, expected ${pin}; the branch moved, ask Claude for a new block`];
  const dirty = git(root, ['status', '--porcelain']).out;
  if (dirty) return [`working tree has changes:\n${dirty}\ncommit, stash or discard them, then run the block again`];
  const sw = git(root, ['switch', '-C', branch, `origin/${branch}`]);
  if (sw.code !== 0) return [`git switch failed: ${sw.err}`];
  const head = git(root, ['rev-parse', 'HEAD']).out;
  if (head !== pin) return [`HEAD is ${head} after the switch, expected ${pin}`];
  return [];
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), branch: null, pin: null, tests: null };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new Error(`${flag} needs a value`);
    if (flag === '--root') opts.root = resolve(value);
    else if (flag === '--branch') opts.branch = value;
    else if (flag === '--pin') opts.pin = value;
    else if (flag === '--tests') opts.tests = Number(value);
    else throw new Error(`unknown option ${flag}; use --root, --branch, --pin or --tests`);
  }
  if ((opts.branch === null) !== (opts.pin === null)) throw new Error('--branch and --pin go together');
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const say = (m) => console.log(m);
  const stamp = (m) => say(`[${new Date().toISOString()}] ${m}`);
  const refuse = (problems) => { problems.forEach((p) => say(`REFUSED: ${p}`)); say('check: FAIL'); process.exit(1); };

  if (opts.branch) {
    stamp(`fetch and switch to ${opts.branch} at ${opts.pin.slice(0, 7)}`);
    const problems = gitPrepare(opts);
    if (problems.length) refuse(problems);
  }
  const major = Number(process.versions.node.split('.')[0]);
  say(`node v${process.versions.node}`);
  if (major < 22) refuse(['Node 22 or later is needed; install it and run again']);

  stamp('node --test (tap reporter)');
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap'], {
    cwd: opts.root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  const lines = `${run.stdout ?? ''}${run.stderr ?? ''}`.split(/\r?\n/);
  lines.filter((l) => /^\s*not ok/.test(l)).forEach(say);
  lines.filter((l) => /^# (tests|pass|fail|skipped) /.test(l)).forEach(say);
  const problems = verdict({ code: run.status, lines, tests: opts.tests });
  if (problems.length) refuse(problems);
  say('check: PASS');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
