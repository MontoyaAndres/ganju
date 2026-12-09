import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ChannelMediaError,
  channelMediaKind,
  channelMediaNote
} from '../src/channelMedia.ts';

test('a file goes to WhatsApp as an image, a video or a document', () => {
  assert.equal(channelMediaKind('image/png'), 'image');
  assert.equal(channelMediaKind('image/jpeg; charset=binary'), 'image');
  assert.equal(channelMediaKind('video/mp4'), 'video');
  // WhatsApp shows other images as files.
  assert.equal(channelMediaKind('image/webp'), 'document');
  assert.equal(channelMediaKind('application/pdf'), 'document');
});

test('the history notes the file by kind and title, and errors say if final', () => {
  assert.equal(channelMediaNote('image', 'Menú'), '[image: Menú]');
  assert.equal(new ChannelMediaError('too big', true).final, true);
  assert.equal(new ChannelMediaError('timeout').final, false);
});
