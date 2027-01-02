// Which project `--project` picks, and what help a command prints.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { otherProject, pickProject } from '../src/context.ts';
import { COMMANDS, commandHelp } from '../src/help.ts';

const linked = { organizationId: 'org-1', projectId: 'p-live' };
const organizations = [
  {
    id: 'org-1',
    name: 'Acme',
    projects: [
      { id: 'p-live', name: 'Support bot' },
      { id: 'p-test', name: 'Support bot (test)' },
      { id: 'p-a', name: 'Twin' },
      { id: 'p-b', name: 'twin' }
    ]
  },
  { id: 'org-2', name: 'Other', projects: [{ id: 'p-x', name: 'Elsewhere' }] }
];

test('--project finds a project of the linked organization by name or id', () => {
  assert.deepEqual(pickProject(organizations, linked, 'support bot (TEST)'), {
    organizationId: 'org-1',
    projectId: 'p-test',
    artifact: 'Support bot (test)'
  });
  assert.equal(
    pickProject(organizations, linked, 'p-test').projectId,
    'p-test'
  );
});

test('an empty --project is refused, not read as the linked project', () => {
  assert.throws(() => otherProject('', 'from-env'), /--project needs/);
  assert.throws(() => otherProject('  ', undefined), /--project needs/);
  assert.throws(() => otherProject(undefined, ''), /GANJU_PROJECT is set/);
  assert.equal(otherProject(undefined, undefined), undefined);
  assert.equal(otherProject('p-flag', ''), 'p-flag');
  assert.equal(otherProject(undefined, ' p-test '), 'p-test');
  assert.equal(otherProject('p-flag', 'p-env'), 'p-flag');
});

test('it never reaches into another organization', () => {
  assert.throws(
    () => pickProject(organizations, linked, 'Elsewhere'),
    /No project named "Elsewhere" in Acme/
  );
});

test('a name two projects share is refused, not guessed', () => {
  assert.throws(
    () => pickProject(organizations, linked, 'twin'),
    /Several projects are named "twin"/
  );
});

test("a command's help shows its own flags and nothing else's", () => {
  const help = commandHelp('deploy') ?? '';
  assert.match(help, /ganju deploy/);
  assert.match(help, /--draft/);
  assert.match(help, /--project <name\|id>/);
  assert.doesNotMatch(help, /--allow-writes/);
  assert.equal(commandHelp('nope'), null);
  // link's own --project means something else.
  assert.equal(
    (commandHelp('link') ?? '').match(/--project <name/g)?.length,
    1
  );
});

test('every command has a summary and a usage line', () => {
  for (const [name, help] of Object.entries(COMMANDS)) {
    assert.ok(help.summary && help.usage.length, name);
  }
});
