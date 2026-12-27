import { test } from 'node:test';
import assert from 'node:assert/strict';

import { applyCodeEdits, readCodePart } from '../src/codeEdits.ts';

const files = { 'index.js': 'const a = 1;\nconst b = 1;\n', 'x.js': 'x' };

test('replaces exact pieces in order and leaves the rest', () => {
  const next = applyCodeEdits(files, [
    { file: 'index.js', old_text: 'a = 1', new_text: 'a = 2' },
    { file: 'index.js', old_text: 'a = 2;', new_text: "a = '$&';" }
  ]);
  assert.equal(next['index.js'], "const a = '$&';\nconst b = 1;\n");
  assert.equal(next['x.js'], 'x');
  assert.equal(files['index.js'], 'const a = 1;\nconst b = 1;\n');
});

test('refuses a piece that is missing, repeated or in no file', () => {
  const edit = (file: string, old_text: string) => () =>
    applyCodeEdits(files, [{ file, old_text, new_text: 'z' }]);
  assert.throws(edit('index.js', 'c = 1'), /not in the file/);
  assert.throws(edit('index.js', '= 1'), /more than once/);
  assert.throws(edit('nope.js', 'x'), /no such file/);
  assert.throws(edit('toString', 'x'), /no such file/);
  assert.throws(edit('index.js', ''), /needs old_text/);
});

test('parts put together give the whole file', () => {
  const text = Array.from({ length: 50 }, (_, i) => `line ${i}`).join('\n');
  const parts: string[] = [];
  let from = 1;
  for (;;) {
    const part = readCodePart(text, from, 60);
    assert.ok(part.text.length <= 60);
    parts.push(part.text);
    if (part.toLine === part.totalLines) break;
    from = part.toLine + 1;
  }
  assert.ok(parts.length > 1);
  assert.equal(parts.join('\n'), text);
});

test('a line longer than the limit comes in pieces, then reading goes on', () => {
  const long = 'a'.repeat(45);
  const text = `first\n${long}\nend`;
  assert.equal(readCodePart(text, 1, 20).toLine, 1);
  const pieces: string[] = [];
  let column: number | null = 1;
  while (column) {
    const part = readCodePart(text, 2, 20, column);
    assert.equal(part.toLine, 2);
    pieces.push(part.text);
    column = part.nextColumn;
  }
  assert.equal(pieces.length, 3);
  assert.equal(pieces.join(''), long);
  assert.equal(readCodePart(text, 3, 20).text, 'end');
  assert.throws(() => readCodePart(text, 4, 20), /between 1 and 3/);
  assert.throws(() => readCodePart(text, 2, 20, 46), /fromColumn/);
});
