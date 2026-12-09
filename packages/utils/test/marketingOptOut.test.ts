import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  isMarketingStopButton,
  marketingOptOutLanguage,
  marketingOptOutNotice,
  marketingOptOutWord
} from '../src/marketingOptOut.ts';

test('a Spanish or Portuguese word answers in that language', () => {
  assert.equal(marketingOptOutLanguage('Baja'), 'es');
  assert.equal(marketingOptOutLanguage('No recibir más'), 'es');
  assert.equal(marketingOptOutLanguage('Não receber mais'), 'pt');
  assert.equal(marketingOptOutLanguage('STOP'), null);
});

test('a message that is only a stop word, or the stop button, opts out', () => {
  for (const text of [
    'STOP',
    'Baja',
    ' No recibir más ',
    'Stop promotions',
    'Não receber mais'
  ]) {
    assert.equal(marketingOptOutWord(text), 'stop', text);
  }
  assert.equal(marketingOptOutWord('ALTA'), 'start');
  assert.equal(marketingOptOutWord('Start'), 'start');
});

test('a stop word inside a sentence is a normal message', () => {
  // "No más" answers the bot's "¿algo más?".
  for (const text of [
    'no más',
    'NO MAS!',
    'no más cebolla por favor',
    'stop the order',
    'la baja de precios',
    '',
    null
  ]) {
    assert.equal(marketingOptOutWord(text), null, String(text));
  }
});

test('the stop button is told apart from a typed word', () => {
  assert.equal(isMarketingStopButton('No recibir más'), true);
  assert.equal(isMarketingStopButton('Stop promotions'), true);
  assert.equal(isMarketingStopButton('STOP'), false);
  assert.equal(isMarketingStopButton('baja'), false);
});

test('the confirmation is in the customer language, and says how to undo it', () => {
  assert.match(marketingOptOutNotice('stop', 'es-CO'), /ALTA/);
  assert.match(marketingOptOutNotice('start', 'es'), /BAJA/);
  assert.match(marketingOptOutNotice('stop', 'fr'), /START/);
});
