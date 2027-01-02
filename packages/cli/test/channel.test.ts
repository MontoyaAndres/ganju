import { test } from 'node:test';
import assert from 'node:assert/strict';

import { channelName, type ChannelRow } from '../src/commands/channel.ts';
import { checkProjectName } from '../src/commands/project.ts';

const row = (platform: string, bot?: object): ChannelRow => ({
  id: 'a',
  platform,
  status: 'ACTIVE',
  llmId: null,
  conversationCount: 0,
  messageCount: 0,
  createdAt: '',
  metadata: bot ? { [platform]: { bot } } : null
});

test('a channel is named as the dashboard names it', () => {
  const cases: [string, object, string][] = [
    [
      'whatsapp',
      { displayPhoneNumber: '+57 300', verifiedName: 'Shop' },
      '+57 300'
    ],
    ['instagram', { username: 'shop', name: 'The Shop' }, '@shop'],
    ['messenger', { username: 'shop', name: 'The Shop' }, 'The Shop'],
    ['telegram', { username: 'shop_bot', firstName: 'Shop' }, '@shop_bot'],
    ['telegram', { firstName: 'Shop' }, 'Shop'],
    ['slack', { username: 'shop', teamName: 'Acme' }, '@shop'],
    ['discord', { globalName: 'Shop' }, 'Shop']
  ];
  for (const [platform, bot, name] of cases) {
    assert.equal(channelName(row(platform, bot)), name, platform);
  }
  assert.equal(channelName(row('telegram')), null);
});

test('a project name is trimmed and 3 to 100 characters', () => {
  assert.equal(checkProjectName('  Support bot '), 'Support bot');
  assert.throws(() => checkProjectName(' ab '), /3 to 100/);
  assert.throws(() => checkProjectName('a'.repeat(101)), /3 to 100/);
});
