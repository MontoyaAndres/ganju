// Instagram's webhook payloads and its byte limit on a message.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  instagramMessageEvents,
  instagramUnsentEvents,
  messengerMessageEvents,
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
    timestamp: 1700,
    appId: null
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

test("a message the customer unsent is read as unsent, the account's are not", () => {
  assert.deepEqual(
    instagramUnsentEvents(
      payload([
        {
          sender: { id: '9001' },
          recipient: { id: '17841400000000001' },
          message: { mid: 'm4', is_deleted: true }
        },
        {
          sender: { id: '17841400000000001' },
          recipient: { id: '9001' },
          message: { mid: 'm6', is_deleted: true, is_echo: true }
        },
        {
          sender: { id: '9001' },
          recipient: { id: '17841400000000001' },
          message: { mid: 'm7', text: 'Hola' }
        }
      ])
    ),
    [{ accountId: '17841400000000001', customerId: '9001', mid: 'm4' }]
  );
  assert.deepEqual(
    instagramUnsentEvents({
      object: 'page',
      entry: [
        {
          id: '1',
          messaging: [
            { sender: { id: '2' }, message: { mid: 'm', is_deleted: true } }
          ]
        }
      ]
    }),
    []
  );
  assert.deepEqual(instagramUnsentEvents(null), []);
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

const pagePayload = (messaging: object[]) => ({
  object: 'page',
  entry: [{ id: '1050000000000001', time: 1, messaging }]
});

test("Messenger's page events are read, and not as Instagram's", () => {
  const body = pagePayload([
    {
      sender: { id: '7001' },
      recipient: { id: '1050000000000001' },
      message: { mid: 'm.1', text: 'Hola' }
    }
  ]);
  assert.equal(instagramMessageEvents(body).length, 0);
  const [event] = messengerMessageEvents(body);
  assert.equal(event.accountId, '1050000000000001');
  assert.equal(event.customerId, '7001');
  assert.equal(event.text, 'Hola');
  assert.equal(messengerMessageEvents(payload([])).length, 0);
});

test("a Messenger echo carries the app that sent it, and a person's none", () => {
  const [ours, person] = messengerMessageEvents(
    pagePayload([
      {
        sender: { id: '1050000000000001' },
        recipient: { id: '7001' },
        message: { mid: 'm.2', text: 'Listo', is_echo: true, app_id: 858 }
      },
      {
        sender: { id: '1050000000000001' },
        recipient: { id: '7001' },
        message: { mid: 'm.3', text: 'Te llamo', is_echo: true }
      }
    ])
  );
  assert.equal(ours.isEcho, true);
  assert.equal(ours.customerId, '7001');
  assert.equal(ours.appId, '858');
  assert.equal(person.appId, null);
});

test('a button tap is read as its title on Messenger only', () => {
  const tap = {
    sender: { id: '7001' },
    recipient: { id: '1050000000000001' },
    postback: { mid: 'm.4', title: 'Empezar', payload: 'GET_STARTED' }
  };
  const [event] = messengerMessageEvents(pagePayload([tap]));
  assert.equal(event.text, 'Empezar');
  assert.equal(event.mid, 'm.4');
  assert.equal(event.isEcho, false);
  assert.equal(
    instagramMessageEvents({ ...pagePayload([tap]), object: 'instagram' })
      .length,
    0
  );
  assert.equal(
    messengerMessageEvents(pagePayload([{ ...tap, postback: { title: 'x' } }]))
      .length,
    0
  );
});

test("Messenger's thumbs-up is told apart from a photo", () => {
  const url = 'https://cdn.example/a.png';
  const [event] = messengerMessageEvents(
    pagePayload([
      {
        sender: { id: '7001' },
        recipient: { id: '1050000000000001' },
        message: {
          mid: 'm.5',
          attachments: [
            { type: 'image', payload: { url, sticker_id: 369239263222822 } },
            { type: 'image', payload: { url } }
          ]
        }
      }
    ])
  );
  assert.deepEqual(event.attachments, [
    { type: 'image', url, stickerId: '369239263222822' },
    { type: 'image', url }
  ]);
});
