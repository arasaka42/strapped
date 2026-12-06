import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Every backlog row records what, where seen, what would make it bite, and a verdict.
// Returns one message per row in a close table that has an empty or missing cell,
// or a verdict that does not start with KEEP, CUT or Resolved.
function emptyCells(markdown) {
  const problems = [];
  let heading = null;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('### ')) heading = line.slice(4);
    if (!heading || !line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells[0] === '#' || /^-+$/.test(cells[0])) continue;
    if (cells.length !== 5 || cells.some((c) => c === '')) {
      problems.push(`"${heading}" row ${cells[0] || '?'}: needs 5 filled cells ` +
        '(#, Item, Where seen, What would make it bite, Verdict); fill the empty one');
    } else if (!/^(KEEP|CUT|Resolved)\b/.test(cells[4])) {
      problems.push(`"${heading}" row ${cells[0]}: verdict "${cells[4]}" must start with KEEP, CUT or Resolved`);
    }
  }
  return problems;
}

test('every backlog close-table row has all five cells filled', () => {
  const problems = emptyCells(readFileSync(new URL('../docs/backlog.md', import.meta.url), 'utf8'));
  assert.deepEqual(problems, []);
});

test('the check catches a row with an empty bite cell', () => {
  const planted = [
    '### Planted close',
    '| # | Item | Where seen | What would make it bite | Verdict |',
    '|---|---|---|---|---|',
    '| 1 | Something | Here |  | CUT |',
  ].join('\n');
  assert.equal(emptyCells(planted).length, 1);
});

test('the check catches a verdict that is not KEEP, CUT or Resolved', () => {
  const planted = [
    '### Planted close',
    '| # | Item | Where seen | What would make it bite | Verdict |',
    '|---|---|---|---|---|',
    '| 1 | Something | Here | Then | Maybe later |',
  ].join('\n');
  assert.match(emptyCells(planted).join('\n'), /must start with KEEP, CUT or Resolved/);
});
