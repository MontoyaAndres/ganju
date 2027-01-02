import { test } from 'node:test';
import assert from 'node:assert/strict';

import { constants } from '@ganju/utils/constants';

import { checkInstructions } from '../src/commands/instructions.ts';
import {
  existingFor,
  matchResource,
  type ResourceRow
} from '../src/commands/resource.ts';
import {
  dashboardUriOf,
  isSearchable,
  MIME_BY_EXTENSION,
  mimeTypeOf,
  titleOf,
  uriOf
} from '../src/resourceFile.ts';

test('every file type sent is one the API accepts', () => {
  const accepted = constants.MIMETYPES as readonly string[];
  for (const [extension, mimeType] of Object.entries(MIME_BY_EXTENSION)) {
    assert.ok(accepted.includes(mimeType), `${extension}: ${mimeType}`);
  }
  assert.ok(accepted.includes(mimeTypeOf('backup.unknown')));
});

test('a file type comes from its extension, whatever the case', () => {
  assert.equal(mimeTypeOf('docs/Menu.PDF'), 'application/pdf');
  assert.equal(mimeTypeOf('README'), 'application/octet-stream');
  assert.equal(isSearchable(mimeTypeOf('notes.md')), true);
  assert.equal(isSearchable(mimeTypeOf('logo.png')), false);
  assert.equal(isSearchable(mimeTypeOf('backup.zip')), false);
});

test('the URI and title come from the file name', () => {
  assert.equal(uriOf('docs/Menú del Día.pdf'), 'resource://menu-del-dia.pdf');
  assert.equal(titleOf('docs/Menú del Día.pdf'), 'Menú del Día');
  assert.equal(titleOf('.env'), '.env');
  assert.equal(titleOf('docs/qa.md'), 'qa.md');
});

test('names in other scripts keep their own URI', () => {
  assert.equal(uriOf('отчет.pdf'), 'resource://отчет.pdf');
  assert.notEqual(uriOf('отчет.pdf'), uriOf('договор.pdf'));
  assert.equal(dashboardUriOf('Menú.pdf'), 'resource://men-.pdf');
});

const row = (id: string, title: string): ResourceRow => ({
  id,
  title,
  uri: `resource://${id}`,
  description: null,
  sourceType: 'FILE',
  status: 'COMPLETED',
  mimeType: 'text/plain',
  size: 1,
  childResourceCount: 0,
  createdAt: ''
});

test('a resource is found by id, URI or title', () => {
  const rows = [row('a', 'Menu'), row('b', 'Policy')];
  for (const name of ['b', 'resource://b', 'Policy']) {
    assert.equal(matchResource(rows, name).id, 'b', name);
  }
  assert.throws(() => matchResource(rows, 'policy'), /no resource/);
});

test('a title two resources share is refused', () => {
  const rows = [row('a', 'Menu'), row('b', 'Menu')];
  assert.throws(() => matchResource(rows, 'Menu'), /2 resources/);
  assert.equal(matchResource(rows, 'a').id, 'a');
});

test('instructions are trimmed, and refused when empty or too long', () => {
  assert.equal(checkInstructions('\uFEFF Be brief.\n'), 'Be brief.');
  assert.throws(() => checkInstructions(' \n'), /empty/);
  const max = constants.BOT_INSTRUCTIONS_MAX_LENGTH;
  assert.equal(checkInstructions(`${'a'.repeat(max)}\n`).length, max);
  assert.throws(() => checkInstructions('a'.repeat(max + 1)), /limit/);
});

test('a file replaces the one the dashboard uploaded under the same name', () => {
  const uploaded = {
    ...row('a', 'Menú'),
    uri: 'resource://men-.pdf',
    fileName: 'Menú.pdf'
  };
  const file = (name: string) => ({ path: name, name, uri: uriOf(name) });
  assert.equal(existingFor([uploaded], file('Menú.pdf'))?.id, 'a');
  // Same dashboard URI, another file.
  assert.equal(existingFor([uploaded], file('Mení.pdf')), undefined);
});
