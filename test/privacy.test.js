import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The repo is public: no personal email, home-folder path or named time zone may
// appear in a tracked file, a commit message, or a commit's author or committer.
// Patterns are generic on purpose, so this file names no personal detail itself.
const root = fileURLToPath(new URL('..', import.meta.url));
const git = (args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const ALLOWED_EMAIL = [
  /^\d+\+[A-Za-z0-9-]+@users\.noreply\.github\.com$/,
  /^noreply@(anthropic|github)\.com$/,
  /@example\.(invalid|com|org)$/,
];
const HOME_PATH = [
  /[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+/g,
  /(?<![A-Za-z0-9])\/(?:Users|home)\/[A-Za-z0-9._-]+/g,
];
const ZONE = /\b(?:Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Z][A-Za-z_]+/g;
// A date followed by a zone abbreviation in parentheses or after a comma; only UTC or GMT may follow.
const DATE_ABBR = /\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{4}[ ,(]+(?!UTC|GMT)([A-Z]{2,5})\b/g;

export function emailProblems(text) {
  return [...text.matchAll(EMAIL)].map((m) => m[0])
    .filter((e) => !ALLOWED_EMAIL.some((re) => re.test(e)))
    .map((e) => `email ${e}: use the GitHub noreply address, or an @example.invalid one in tests`);
}

export function leakProblems(text) {
  const out = emailProblems(text);
  for (const re of HOME_PATH) {
    for (const m of text.matchAll(re)) out.push(`home-folder path ${m[0]}: write ~\\... or build it from $HOME`);
  }
  for (const m of text.matchAll(ZONE)) out.push(`time zone ${m[0]}: write times as UTC or a UTC offset such as UTC+8`);
  for (const m of text.matchAll(DATE_ABBR)) out.push(`time zone ${m[0]}: write the zone as UTC or a UTC offset such as UTC+8`);
  return out;
}

test('privacy check catches planted leaks and allows the safe forms', () => {
  const at = '@';
  assert.equal(emailProblems(`x someone${at}mail.example.net y`).length, 1);
  assert.equal(emailProblems(`12+someone${at}users.noreply.github.com`).length, 0);
  assert.equal(emailProblems(`noreply${at}anthropic.com t${at}example.invalid`).length, 0);
  const bs = '\\';
  assert.equal(leakProblems(`C:${bs}Users${bs}someone${bs}Desktop`).length, 1);
  assert.equal(leakProblems('cd /' + 'home/someone/app').length, 1);
  assert.equal(leakProblems(`Join-Path $HOME 'Desktop${bs}x' and ~${bs}Desktop`).length, 0);
  assert.equal(leakProblems('zone ' + 'Europe' + '/Paris').length, 1);
  assert.equal(leakProblems('6 Dec 2026 (UTC+8), 7 Dec 2026, GMT+8, 8 Dec 2026 (UTC)').length, 0);
  assert.equal(leakProblems('6 Dec 2026 (' + 'XYZ)').length, 1);
  assert.equal(leakProblems('6 December 2026, ' + 'XYZT').length, 1);
});

test('no tracked file leaks personal details', () => {
  const files = git(['ls-files', '-z']).split('\0').filter(Boolean);
  const out = [];
  for (const f of files) {
    const buf = readFileSync(join(root, f));
    if (buf.includes(0)) continue; // binary
    for (const p of leakProblems(buf.toString('utf8'))) out.push(`${f}: ${p}`);
  }
  assert.deepEqual(out, []);
});

test('no commit carries a personal email or detail', () => {
  const out = [];
  for (const line of git(['log', '--format=%h %ae%n%h %ce']).split('\n').filter(Boolean)) {
    const [sha, email] = line.split(' ');
    if (!ALLOWED_EMAIL.some((re) => re.test(email))) {
      out.push(`${sha}: author or committer ${email}: tick "Keep my email addresses private" at github.com/settings/emails and set git user.email to the noreply address`);
    }
  }
  for (const p of leakProblems(git(['log', '--format=%B']))) out.push(`commit message: ${p}`);
  assert.deepEqual(out, []);
});
