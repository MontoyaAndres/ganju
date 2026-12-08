import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  takeLeakedToolCalls,
  withoutSentFilePlaceholders
} from '../src/leakedToolCalls.ts';

const tools = new Set(['send-resource', 'data-query']);

test('takes out calls written as text and returns them', () => {
  const reply = [
    '¡Claro que sí! Aquí tienes nuestro menú:',
    '',
    '{ "action": "send-resource", "uri": "resource://menu-1.jpeg" }',
    '{ "action": "send-resource", "uri": "resource://menu-2.jpeg" }',
    '',
    '¡Quedo atento! ❤️'
  ].join('\n');
  const { text, calls } = takeLeakedToolCalls(reply, tools);
  assert.equal(
    text,
    '¡Claro que sí! Aquí tienes nuestro menú:\n\n¡Quedo atento! ❤️'
  );
  assert.deepEqual(calls, [
    { name: 'send-resource', arguments: { uri: 'resource://menu-1.jpeg' } },
    { name: 'send-resource', arguments: { uri: 'resource://menu-2.jpeg' } }
  ]);
});

test('reads the name and arguments shapes models use, across lines and in code blocks', () => {
  const reply =
    'Aquí va:\n```json\n{\n  "name": "data-query",\n  "arguments": { "table": "menu", "where": { "nombre": "a}b" } }\n}\n```\nListo.';
  const { text, calls } = takeLeakedToolCalls(reply, tools);
  assert.equal(text, 'Aquí va:\n\nListo.');
  assert.deepEqual(calls, [
    {
      name: 'data-query',
      arguments: { table: 'menu', where: { nombre: 'a}b' } }
    }
  ]);
});

test('leaves JSON that names no tool of the turn, and JSON inside a sentence', () => {
  const reply = [
    'Tu pedido:',
    '{ "action": "borrar-todo" }',
    '{ "producto": "marquesita" }',
    'Puedes enviar { "action": "send-resource" } si quieres.'
  ].join('\n');
  assert.deepEqual(takeLeakedToolCalls(reply, tools), {
    text: reply,
    calls: []
  });
});

test('leaves text with an unclosed or invalid object as it is', () => {
  const reply = '{ "action": "send-resource", "uri": \nsin cerrar';
  assert.deepEqual(takeLeakedToolCalls(reply, tools), {
    text: reply,
    calls: []
  });
});

test('takes out placeholders for the files sent with the reply', () => {
  assert.equal(
    withoutSentFilePlaceholders(
      'Aquí tienes nuestro menú:\n\n[image: menu1]<br />[Imagen: Menu2]\n\n¿Te gustaría pedir algo?',
      ['menu1', 'menu2']
    ),
    'Aquí tienes nuestro menú:\n\n¿Te gustaría pedir algo?'
  );
});

test('leaves brackets that name no file sent with the reply', () => {
  const reply = 'Mira [image: carta] y [nota: menu1 viejo].';
  assert.equal(withoutSentFilePlaceholders(reply, ['menu1']), reply);
  assert.equal(withoutSentFilePlaceholders(reply, []), reply);
});
