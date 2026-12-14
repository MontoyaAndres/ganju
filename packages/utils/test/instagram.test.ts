// Instagram's webhook payloads and its byte limit on a message.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  instagramMessageEvents,
  instagramPayloadShape,
  splitByBytes
} from '../src/instagram.ts';
import { mintSignedToken, verifySignedToken } from '../src/signedToken.ts';

const payload = (messaging: object[]) => ({
  object: 'instagram',
  entry: [{ id: '17841400000000001', time: 1, messaging }]
});

test("a customer's message is read with its account and customer", () => {
  const [event] = instagramMessageEvents(
    payload([
      {
        sender: { id: '9001' },
        recipient: { id: '17841400000000001' },
        timestamp: 1700,
        message: { mid: 'm1', text: 'Hola' }
      }
    ])
  );
  assert.deepEqual(event, {
    accountId: '17841400000000001',
    customerId: '9001',
    mid: 'm1',
    text: 'Hola',
    isEcho: false,
    attachments: [],
    storyReply: null,
    timestamp: 1700
  });
});

test('an echo is addressed to the customer it was sent to', () => {
  const [event] = instagramMessageEvents(
    payload([
      {
        sender: { id: '17841400000000001' },
        recipient: { id: '9001' },
        message: { mid: 'm2', text: 'Ya va', is_echo: true }
      }
    ])
  );
  assert.equal(event.customerId, '9001');
  assert.equal(event.isEcho, true);
});

test('attachments and story replies are kept', () => {
  const [event] = instagramMessageEvents(
    payload([
      {
        sender: { id: '9001' },
        recipient: { id: '17841400000000001' },
        message: {
          mid: 'm3',
          attachments: [
            { type: 'image', payload: { url: 'https://cdn/x.jpg' } }
          ],
          reply_to: { story: { id: 's1', url: 'https://cdn/s.mp4' } }
        }
      }
    ])
  );
  assert.deepEqual(event.attachments, [
    { type: 'image', url: 'https://cdn/x.jpg' }
  ]);
  assert.deepEqual(event.storyReply, { id: 's1', url: 'https://cdn/s.mp4' });
});

test('deleted, unsupported, reactions and other objects are left out', () => {
  assert.deepEqual(
    instagramMessageEvents(
      payload([
        {
          sender: { id: '9001' },
          recipient: { id: '17841400000000001' },
          message: { mid: 'm4', is_deleted: true }
        },
        {
          sender: { id: '9001' },
          recipient: { id: '17841400000000001' },
          message: { mid: 'm5', is_unsupported: true }
        },
        {
          sender: { id: '9001' },
          recipient: { id: '17841400000000001' },
          reaction: { mid: 'm1', action: 'react', emoji: '❤' }
        }
      ])
    ),
    []
  );
  assert.deepEqual(instagramMessageEvents({ object: 'page', entry: [] }), []);
  assert.deepEqual(instagramMessageEvents(null), []);
});

test('the shape of a call names its keys and never its text or ids', () => {
  const shape = instagramPayloadShape(
    payload([
      {
        sender: { id: '9001' },
        recipient: { id: '17841400000000001' },
        message_edit: { mid: 'm9', text: 'secreto', num_edit: 0 }
      }
    ])
  ).join();
  assert.equal(shape, 'messaging(message_edit,recipient,sender)');
  assert.deepEqual(
    instagramPayloadShape({
      object: 'instagram',
      entry: [
        { id: '1', changes: [{ field: 'messages', value: { text: 'x' } }] }
      ]
    }),
    ['change messages(text)']
  );
  assert.deepEqual(instagramPayloadShape(null), ['no entry: ']);
});

test('replies are split by UTF-8 bytes at a word, keeping characters whole', () => {
  const text = 'ñandú '.repeat(200).trim();
  const chunks = splitByBytes(text, 1000);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(new TextEncoder().encode(chunk).length <= 1000);
    assert.ok(!chunk.startsWith(' ') && !chunk.endsWith(' '));
  }
  assert.equal(chunks.join(' '), text);
  assert.deepEqual(splitByBytes('corto', 1000), ['corto']);
  assert.deepEqual(splitByBytes('', 1000), []);
  const emoji = '😀'.repeat(300);
  for (const chunk of splitByBytes(emoji, 1000)) {
    assert.ok(new TextEncoder().encode(chunk).length <= 1000);
    assert.equal(chunk.length % 2, 0);
  }
});

test('a signed token verifies only for its purpose and before it expires', async () => {
  const token = await mintSignedToken('a', { x: 1 }, 'secret', 60_000, 0);
  assert.deepEqual(await verifySignedToken(token, 'a', 'secret', 1000), {
    x: 1
  });
  assert.equal(await verifySignedToken(token, 'b', 'secret', 1000), null);
  assert.equal(await verifySignedToken(token, 'a', 'other', 1000), null);
  assert.equal(await verifySignedToken(token, 'a', 'secret', 120_000), null);
  assert.equal(await verifySignedToken('junk', 'a', 'secret'), null);
});
