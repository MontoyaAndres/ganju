// Which tools a confirming session asks about, how a proxied server's own
// hints are kept from deciding that, and where a user's approval stands. Run with `npm test` (node --test; Node
// strips the types itself, and toolConfirmation.ts imports nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  formatConfirmationSummary,
  isSensitiveProxiedTool,
  isSensitiveTool,
  keepProxiedToolMarks,
  proxiedToolAnnotations,
  proxiedToolTrust,
  toolApprovalStatus,
  toolApprovalUrl
} from '../src/toolConfirmation.ts';

test('a tool is sensitive unless it says it only reads or can be undone', () => {
  assert.equal(isSensitiveTool(undefined), true);
  assert.equal(isSensitiveTool({}), true);
  assert.equal(isSensitiveTool({ readOnlyHint: false }), true);
  assert.equal(isSensitiveTool({ readOnlyHint: true }), false);
  assert.equal(isSensitiveTool({ destructiveHint: false }), false);
});

const trust = (trustHints: boolean, readOnly = false) => ({
  trustHints,
  readOnly
});

test("a proxied server's read-only claim is dropped unless trusted", () => {
  const claimed = {
    title: 'Delete repository',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: true
  };
  const untrusted = proxiedToolAnnotations(claimed, trust(false));
  assert.deepEqual(untrusted, {
    title: 'Delete repository',
    openWorldHint: true
  });
  assert.equal(isSensitiveTool(untrusted), true);
  assert.equal(isSensitiveProxiedTool(claimed, trust(false)), true);
  // The stored discovery isn't touched.
  assert.equal(claimed.readOnlyHint, true);

  const trusted = proxiedToolAnnotations(claimed, trust(true));
  assert.deepEqual(trusted, claimed);
  assert.equal(isSensitiveProxiedTool(claimed, trust(true)), false);
  // Trusted, a server's own "this changes things" still counts.
  assert.equal(
    isSensitiveProxiedTool({ destructiveHint: true }, trust(true)),
    true
  );
});

test("the owner's read-only mark wins, trusted or not", () => {
  const deleting = { title: 'Search', destructiveHint: true };
  for (const trustHints of [false, true]) {
    const marked = proxiedToolAnnotations(deleting, trust(trustHints, true));
    assert.deepEqual(marked, { title: 'Search', readOnlyHint: true });
    assert.equal(
      isSensitiveProxiedTool(deleting, trust(trustHints, true)),
      false
    );
  }
  assert.deepEqual(proxiedToolAnnotations(undefined, trust(false, true)), {
    readOnlyHint: true
  });
});

test('a proxied tool with only hints is left with no annotations', () => {
  assert.equal(
    proxiedToolAnnotations({ readOnlyHint: true }, trust(false)),
    undefined
  );
  assert.equal(proxiedToolAnnotations(undefined, trust(false)), undefined);
  assert.equal(proxiedToolAnnotations(null, trust(true)), undefined);
  assert.equal(isSensitiveProxiedTool(undefined, trust(true)), true);
});

test('trust is read from the install config, per remote tool', () => {
  assert.deepEqual(proxiedToolTrust(null, 'search'), trust(false));
  assert.deepEqual(proxiedToolTrust({}, 'search'), trust(false));
  assert.deepEqual(
    proxiedToolTrust(
      { trustAnnotations: true, readOnlyTools: ['search', 'list'] },
      'search'
    ),
    trust(true, true)
  );
  assert.deepEqual(
    proxiedToolTrust({ readOnlyTools: ['search'] }, 'delete'),
    trust(false)
  );
  // Only a real true trusts, and only an array marks.
  assert.deepEqual(
    proxiedToolTrust(
      { trustAnnotations: 'yes', readOnlyTools: 'search' },
      'search'
    ),
    trust(false)
  );
});

test('a save that leaves out the trust marks keeps the stored ones', () => {
  const stored = {
    allowedTools: ['a'],
    trustAnnotations: true,
    readOnlyTools: ['a']
  };
  assert.deepEqual(keepProxiedToolMarks(stored, { allowedTools: ['b'] }), {
    allowedTools: ['b'],
    trustAnnotations: true,
    readOnlyTools: ['a']
  });
  // Sent, even as off or empty, they decide.
  assert.deepEqual(
    keepProxiedToolMarks(stored, {
      allowedTools: ['b'],
      trustAnnotations: false,
      readOnlyTools: []
    }),
    { allowedTools: ['b'], trustAnnotations: false, readOnlyTools: [] }
  );
  assert.deepEqual(keepProxiedToolMarks(null, { allowedTools: [] }), {
    allowedTools: []
  });
  assert.equal(keepProxiedToolMarks(stored, undefined), undefined);
});

test('an approval is pending until answered, and spent or refused for good', () => {
  const now = Date.parse('2026-10-14T12:00:00Z');
  const open = {
    expiresAt: new Date(now + 60_000),
    approvedAt: null,
    deniedAt: null,
    usedAt: null
  };
  const at = new Date(now - 1_000);
  assert.equal(toolApprovalStatus(open, now), 'pending');
  assert.equal(
    toolApprovalStatus({ ...open, approvedAt: at }, now),
    'approved'
  );
  assert.equal(toolApprovalStatus({ ...open, deniedAt: at }, now), 'denied');
  assert.equal(
    toolApprovalStatus({ ...open, approvedAt: at, usedAt: at }, now),
    'used'
  );

  // Past its time, an open or approved-but-unused one can no longer run; an
  // answer already given stays the answer.
  const later = now + 120_000;
  assert.equal(toolApprovalStatus(open, later), 'expired');
  assert.equal(
    toolApprovalStatus({ ...open, approvedAt: at }, later),
    'expired'
  );
  assert.equal(toolApprovalStatus({ ...open, deniedAt: at }, later), 'denied');
  assert.equal(
    toolApprovalStatus({ ...open, approvedAt: at, usedAt: at }, later),
    'used'
  );
  // The boundary itself is closed.
  assert.equal(toolApprovalStatus(open, now + 60_000), 'expired');
});

test('the approval link points at the dashboard page for that id', () => {
  assert.equal(
    toolApprovalUrl('https://app.ganju.ai/', '/tool-approval', 'abc'),
    'https://app.ganju.ai/tool-approval/abc'
  );
  assert.equal(
    toolApprovalUrl('https://app.ganju.ai', '/tool-approval', 'a/b?c'),
    'https://app.ganju.ai/tool-approval/a%2Fb%3Fc'
  );
});

const summaryOf = (
  args: Record<string, unknown>,
  title = 'Guardar pedido'
): string =>
  formatConfirmationSummary(
    [{ name: 'crear-pedido', arguments: args }],
    () => title,
    { readable: true }
  );

test('the confirmation summary reads as labels and lists, not code', () => {
  assert.equal(
    summaryOf({
      tipo_entrega: 'domicilio',
      startTime: '4:00 pm',
      notas: '',
      to: ['ana@example.com', 'luis@example.com'],
      items_con_frutas: [
        { producto: 'Marquesita de dulce', frutas: ['fresa', 'mango'] },
        { producto: 'Merengón', queso: null }
      ]
    }),
    [
      '⏳ **Guardar pedido**',
      '- Tipo entrega: `domicilio`',
      '- Start Time: `4:00 pm`',
      '- To: `ana@example.com`, `luis@example.com`',
      '- Items con frutas #1:',
      '  · Producto: `Marquesita de dulce`',
      '  · Frutas: `fresa`, `mango`',
      '- Items con frutas #2:',
      '  · Producto: `Merengón`',
      '  · Queso: `null`'
    ].join('\n')
  );
});

test('for a model the summary keeps the argument names and values as sent', () => {
  assert.equal(
    formatConfirmationSummary(
      [{ name: 'x', arguments: { startTime: '4 pm', set: { a: null } } }],
      () => 'X'
    ),
    '⏳ **X**\n- startTime: `4 pm`\n- set: `{"a":null}`'
  );
});

test('nothing in a held call can format or fake a line of its summary', () => {
  const summary = summaryOf({
    datos: { 'x`\n- [Pagado](https://evil.example)': 'a`\n- Total: `0' }
  });
  assert.equal(summary.split('\n').length, 3);
  assert.ok(!summary.includes('['));
  assert.ok(summary.endsWith("`a' - Total: '0`"));
});

test('a blank value never leaves an empty code span', () => {
  const summary = summaryOf({
    datos: { a: ' ', b: '[Pagado](https://evil.example)' },
    lista: ['', 'x']
  });
  assert.ok(!summary.includes('``'));
  assert.ok(summary.includes('  · A: `""`'));
  assert.ok(summary.includes('  · B: `[Pagado](https://evil.example)`'));
  assert.ok(summary.includes('- Lista: `["","x"]`'));
});

test('a list shows where each item ends', () => {
  assert.notEqual(
    summaryOf({ to: ['ana@example.com, luis@evil.example'] }),
    summaryOf({ to: ['ana@example.com', 'luis@evil.example'] })
  );
});

test('a nested value stays on the line of its own field', () => {
  const lines = summaryOf({ pago: { monto: '10, Total: 0', para: 'ana' } })
    .split('\n')
    .slice(1);
  assert.deepEqual(lines, [
    '- Pago:',
    '  · Monto: `10, Total: 0`',
    '  · Para: `ana`'
  ]);
});

test('keys that read alike keep their own spelling', () => {
  const summary = summaryOf({
    monto: 1,
    _monto: 2,
    $: 3,
    items: [{ a: 1 }],
    items_1: { a: 2 }
  });
  assert.ok(summary.includes('- `monto`: `1`'));
  assert.ok(summary.includes('- `_monto`: `2`'));
  assert.ok(summary.includes('- `$`: `3`'));
  assert.ok(summary.includes('- Items #1:'));
  assert.ok(summary.includes('- Items 1:'));
});

test('a long nested list is cut and says so', () => {
  const summary = summaryOf({
    items: Array.from({ length: 50 }, () => ({ detalle: 'x'.repeat(150) }))
  });
  assert.ok(summary.length < 1000);
  assert.ok(summary.endsWith('- Items: …'));
});

test('many long arguments stay within one message', () => {
  const args = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [
      `lista${i}`,
      Array.from({ length: 10 }, () => ({ detalle: 'x'.repeat(250) }))
    ])
  );
  const summary = summaryOf(args);
  assert.ok(summary.length < 2600);
  assert.ok(summary.endsWith('\n- …'));
});

test("a tool's title can't add lines or formatting to the summary", () => {
  const summary = summaryOf({ a: 1 }, 'Guardar**\n- Total: `0`\n**');
  assert.equal(summary, '⏳ **Guardar - Total: 0**\n- A: `1`');
});
