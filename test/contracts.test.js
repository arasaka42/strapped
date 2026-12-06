import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// AGENTS.md "Project-specific contracts", held by checks instead of prose.
const root = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['.git', 'node_modules', 'scratch', 'private']);

function files(dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const p = join(dir, e.name);
    return e.isDirectory() ? files(p) : [relative(root, p).split(sep).join('/')];
  });
}
const read = (path) => readFileSync(join(root, path), 'utf8');

// Source with comments and string contents blanked, so a comment that names a
// global (or promises not to use it) can't make or break a check.
export function code(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '$1$1');
}

// Every module specifier a file imports (static, side-effect and dynamic).
export function imports(src) {
  const found = [];
  for (const m of src.matchAll(/\bfrom\s*(['"])([^'"]+)\1|\bimport\s*\(?\s*(['"])([^'"]+)\3/g)) found.push(m[2] ?? m[4]);
  return found;
}

const BROWSER = /\b(window|document|navigator|indexedDB|IDBKeyRange|localStorage|fetch)\b/;
const sources = () => files().filter((f) => f.endsWith('.js') && !f.startsWith('test/') && !f.startsWith('tools/'));

test('dsp/ is pure: imports only dsp/ siblings and touches no browser global', () => {
  const problems = [];
  for (const f of sources().filter((f) => f.startsWith('dsp/'))) {
    const src = read(f);
    for (const i of imports(src)) if (!i.startsWith('./')) problems.push(`${f} imports ${i}; dsp/ takes arrays in and gives numbers out, so pass the data in from the caller`);
    const g = code(src).match(BROWSER);
    if (g) problems.push(`${f} uses ${g[1]}; move that call to ui/, ble/ or store/ and pass its result in`);
  }
  assert.deepEqual(problems, []);
});

test('ble/ parsers are pure functions over bytes', () => {
  const problems = [];
  for (const f of ['ble/heart-rate.js', 'ble/pmd.js']) {
    const src = read(f);
    if (imports(src).length) problems.push(`${f} imports ${imports(src).join(', ')}; parsers take bytes and return values, so move the dependency to ble/connect.js`);
    const g = code(src).match(BROWSER);
    if (g) problems.push(`${f} uses ${g[1]}; Bluetooth and browser calls belong in ble/connect.js`);
  }
  assert.deepEqual(problems, []);
});

test('store/ is the only code that touches IndexedDB', () => {
  const offenders = sources().filter((f) => !f.startsWith('store/') && /\b(indexedDB|IDBKeyRange)\b/.test(code(read(f))));
  assert.deepEqual(offenders, [], 'move IndexedDB calls into store/ and call its functions instead');
});

test('no dependencies: package.json lists none', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.equal(pkg[key], undefined, `remove package.json "${key}": the app runs as written and tests use node: modules only`);
  }
});

test('every .js file under test/ is a *.test.js file', () => {
  const stray = files().filter((f) => f.startsWith('test/') && f.endsWith('.js') && !f.endsWith('.test.js'));
  assert.deepEqual(stray, [], 'node --test counts every .js under test/ as a test; rename it *.test.js or move the helper out of test/');
});

test('anything under a private/ folder is git-ignored', () => {
  for (const p of ['test/fixtures/private/night.csv', 'private/notes.txt']) {
    const r = spawnSync('git', ['-C', root, 'check-ignore', '-q', p]);
    assert.equal(r.status, 0, `${p} is not ignored; keep "private/" in .gitignore so recordings never enter the repo`);
  }
});

test('the checks see what they look for in planted sources', () => {
  assert.deepEqual(imports("import { a } from '../ui/x.js';\nimport './y.js';\nconst m = await import('z');"), ['../ui/x.js', './y.js', 'z']);
  assert.match(code('const db = indexedDB.open(1);'), BROWSER);
  assert.doesNotMatch(code('// no indexedDB here\n/* window */ const s = "navigator";'), BROWSER);
});
