import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  failuresOf,
  mentions,
  parseCases,
  type ChatReply
} from '../src/chatCases.ts';

const reply = (
  text: string,
  actions: string[] = [],
  status: 'ran' | 'skipped' | 'asked' = 'ran'
): ChatReply => ({
  capped: false,
  text,
  files: [],
  buttons: null,
  sources: ['Menú 2027'],
  model: 'm',
  available: ['search-resources', 'data-write'],
  actions: actions.map(name => ({
    name,
    title: name,
    input: {},
    status,
    output: null,
    error: null,
    latencyMs: 1
  }))
});

const [sample] = parseCases(`
cases:
  - name: Takes an order
    send: [Hola, Quiero dos]
    expect:
      calls: data-write
      says: 41000
`);

test('cases are read from YAML, one value or a list', () => {
  assert.equal(sample.name, 'Takes an order');
  assert.deepEqual(sample.send, ['Hola', 'Quiero dos']);
  assert.deepEqual(sample.expect.calls, ['data-write']);
  assert.deepEqual(sample.expect.says, ['41000']);
});

test('a file that would check nothing is refused', () => {
  assert.throws(() => parseCases('cases: []'), /no cases/);
  assert.throws(() => parseCases('- send: Hi'), /checks nothing/);
  assert.throws(
    () => parseCases('- send: Hi\n  expect: { says: a, sais: b }'),
    /unknown key: sais/
  );
  assert.throws(() => parseCases('a: ['), /not valid YAML/);
  assert.throws(() => parseCases('- send: []\n  expect: { says: a }'), /send/);
  assert.throws(
    () => parseCases('- send: a\n  expect: { calls: [] }'),
    /calls/
  );
});

test('an amount is checked as it was written', () => {
  const [item] = parseCases('- send: 010\n  expect: { says: 41.000 }');
  assert.deepEqual(item.send, ['010']);
  assert.deepEqual(item.expect.says, ['41.000']);
});

test('without a list of actions, a name is not called a typo', () => {
  const [item] = parseCases(
    '- send: Hi\n  expect: { never_calls: data-write }'
  );
  const fixed = { ...reply('En un momento'), available: [] };
  assert.deepEqual(failuresOf(item.expect, [fixed]), []);
});

test('text matches whatever the case and accents, or by pattern', () => {
  assert.ok(mentions('¿Qué SALSA quieres?', 'que salsa'));
  assert.ok(mentions('Total: $41.000', '/41[.,]?000/'));
  assert.ok(!mentions('Total: $4.100', '/41[.,]?000/'));
});

test('an action counts as called when it ran, was held back or asked', () => {
  for (const status of ['ran', 'skipped', 'asked'] as const) {
    const replies = [reply('Hola'), reply('Son 41000', ['data-write'], status)];
    assert.deepEqual(failuresOf(sample.expect, replies), [], status);
  }
  assert.match(
    failuresOf(sample.expect, [reply('41000')])[0],
    /didn't call data-write/
  );
});

test('a misspelled action fails instead of passing quietly', () => {
  const [item] = parseCases(
    '- send: Hi\n  expect: { never_calls: data-wirte }'
  );
  assert.match(failuresOf(item.expect, [reply('ok')])[0], /no action/);
});

test('says reads the last reply, never_says every one', () => {
  const [item] = parseCases(
    '- send: [a, b]\n  expect: { says: listo, never_says: error, cites: menu }'
  );
  const failures = failuresOf(item.expect, [
    reply('Listo, hubo un error'),
    reply('Adiós')
  ]);
  assert.equal(failures.length, 2);
  assert.match(failures[0], /last reply/);
  assert.match(failures[1], /said "error"/);
});
