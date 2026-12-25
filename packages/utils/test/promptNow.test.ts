import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  firstTimeZone,
  formatPromptNow,
  historySentLabels,
  historySentMark,
  withoutSentMark
} from '../src/promptNow.ts';

// 9:41 pm on Tuesday in Bogotá, already Wednesday in UTC.
const now = new Date('2026-12-09T02:41:00Z');

test('gives now as the wall clock in the zone, with its offset', () => {
  const text = formatPromptNow(now, 'America/Bogota');
  assert.match(
    text,
    /Tuesday, December 8, 2026 at 21:41 in America\/Bogota \(UTC-05:00\)/
  );
});

test('says UTC when no zone is known', () => {
  assert.match(
    formatPromptNow(now, null),
    /Wednesday, December 9, 2026 at 02:41 UTC\./
  );
});

test('takes the first real zone', () => {
  assert.equal(
    firstTimeZone(null, '', 'Mars/Base', ' America/Bogota ', 'UTC'),
    'America/Bogota'
  );
  assert.equal(firstTimeZone(undefined, 'nope'), null);
});

const at = (iso: string) => new Date(iso);

test('leaves a recent chat undated', () => {
  assert.deepEqual(historySentLabels([], now, 'America/Bogota'), []);
  assert.deepEqual(
    historySentLabels(
      [at('2026-12-09T02:30:00Z'), at('2026-12-09T02:31:00Z')],
      now,
      'America/Bogota'
    ),
    [null, null]
  );
});

test('dates a chat picked up on another day, in the zone', () => {
  assert.deepEqual(
    historySentLabels(
      [at('2026-12-07T02:19:00Z'), at('2026-12-07T02:20:00Z')],
      now,
      'America/Bogota'
    ),
    ['Sunday, December 6 at 21:19', null]
  );
});

test('dates every stretch, by day or by hours of silence', () => {
  assert.deepEqual(
    historySentLabels(
      [
        at('2026-12-07T15:00:00Z'),
        at('2026-12-08T14:00:00Z'),
        at('2026-12-08T14:01:00Z'),
        at('2026-12-09T02:40:00Z')
      ],
      now,
      'America/Bogota'
    ),
    [
      'Monday, December 7 at 10:00',
      'Tuesday, December 8 at 09:00',
      null,
      'Tuesday, December 8 at 21:40'
    ]
  );
});

test('gives the year of a message from another year', () => {
  assert.deepEqual(
    historySentLabels([at('2025-12-24T20:00:00Z')], now, 'America/Bogota'),
    ['Wednesday, December 24, 2025 at 15:00']
  );
});

test('takes a copied mark off the start of a reply, and only there', () => {
  const mark = historySentMark('Friday, December 25 at 10:02');
  assert.equal(
    withoutSentMark(`${mark}Sí, estamos abiertos`),
    'Sí, estamos abiertos'
  );
  assert.equal(withoutSentMark(`${mark}\n${mark}Hola`), 'Hola');
  assert.equal(
    withoutSentMark('Hola (Sent by mail:) ok'),
    'Hola (Sent by mail:) ok'
  );
  assert.equal(
    withoutSentMark('(Sentimos la demora) Hola'),
    '(Sentimos la demora) Hola'
  );
});
