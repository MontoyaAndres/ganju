import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatRanToolsNote, ranToolNames } from '../src/ranTools.ts';

test('names each tool that worked once, in order', () => {
  assert.deepEqual(
    ranToolNames([
      { toolName: 'ver-horario', output: { content: [] } },
      { toolName: 'data-query', output: { content: [] } },
      { toolName: 'data-query', output: { content: [] } },
      { toolName: 'crear-pedido', output: null, errorMessage: 'timeout' },
      { toolName: 'mis-pedidos', output: { isError: true, content: [] } }
    ]),
    ['ver-horario', 'data-query']
  );
});

test('lists the tools by reply, latest first', () => {
  const note = formatRanToolsNote([['data-query'], [], ['calcular-pedido']]);
  assert.match(
    note!,
    /\(your latest reply: calcular-pedido; 2 before it: data-query\)/
  );
});

test('says nothing when no earlier reply ran a tool', () => {
  assert.equal(formatRanToolsNote([]), null);
  assert.equal(formatRanToolsNote([[], []]), null);
});
