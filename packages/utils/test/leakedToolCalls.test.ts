import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  takeLeakedToolCalls,
  takeWrittenFiles,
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

const menus = [
  { uri: 'resource://menu-1.jpeg', title: 'menu1' },
  { uri: 'resource://menu-2.jpeg', title: 'menu2' }
];

test('takes out files written as JSON or in brackets and returns them', () => {
  for (const [first, second] of [
    ['{ "image": "menu1" }\n', '{ "image": "menu2" }'],
    ['{ "image": "menu1" }<br />', '{ "image": "menu2" }'],
    [
      '{ "image": "resource://menu-1.jpeg" }\n',
      '{ "file": "resource://menu-2.jpeg" }'
    ],
    ['[image: menu1]\n', '[Imagen: Menu2]'],
    ['```json\n{ "image": "menu1" }\n', '{ "image": "menu2" }\n```']
  ]) {
    const reply = `¡Claro! Aquí tienes la carta:\n\n${first}${second}\n\n¿Algo más?`;
    assert.deepEqual(takeWrittenFiles(reply, menus), {
      text: '¡Claro! Aquí tienes la carta:\n\n¿Algo más?',
      files: menus
    });
  }
});

test('returns a file written twice once', () => {
  assert.deepEqual(
    takeWrittenFiles('[image: menu1]\n{ "image": "menu1" }', menus),
    { text: '', files: [menus[0]] }
  );
});

test('leaves text that names no file, or one of two with that title', () => {
  for (const reply of [
    'Mira [image: carta] y [nota: menu1].',
    '{ "producto": "menu1" }',
    '{ "image": "menu1", "precio": 3 }',
    'Escribe { "image": "menu1" } en tu código.',
    'El menu1 está listo.'
  ]) {
    assert.deepEqual(takeWrittenFiles(reply, menus), {
      text: reply,
      files: []
    });
  }
  const twins = [menus[0], { ...menus[1], title: 'Menu1' }];
  assert.deepEqual(takeWrittenFiles('[image: menu1]', twins), {
    text: '[image: menu1]',
    files: []
  });
});
