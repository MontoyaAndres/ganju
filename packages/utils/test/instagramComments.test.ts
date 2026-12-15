import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  COMMENT_DAILY_LIMIT_DEFAULT,
  instagramCommentEvents,
  matchedCommentKeyword,
  resolveCommentReply
} from '../src/instagramComments.ts';

test('a keyword matches as whole words, in any case and without accents', () => {
  const keywords = ['menu', 'lista de precios', '🔥'];
  assert.equal(matchedCommentKeyword('¿Me pasas el MENÚ?', keywords), 'menu');
  assert.equal(matchedCommentKeyword('#menu', keywords), 'menu');
  assert.equal(matchedCommentKeyword('qué menudo lío', keywords), null);
  assert.equal(
    matchedCommentKeyword('Lista  de\nprecios porfa', keywords),
    'lista de precios'
  );
  assert.equal(matchedCommentKeyword('lo quiero🔥🔥', keywords), '🔥');
  assert.equal(matchedCommentKeyword('', keywords), null);
  assert.equal(matchedCommentKeyword('hola', ['  ']), null);
});

test('comments are read in both shapes Meta documents', () => {
  const direct = {
    object: 'instagram',
    entry: [
      {
        id: '17',
        field: 'comments',
        value: {
          id: 'c1',
          from: { id: '5', username: 'ana' },
          text: 'MENU',
          media: { id: 'm1' }
        }
      }
    ]
  };
  const event = {
    accountId: '17',
    commentId: 'c1',
    fromId: '5',
    username: 'ana',
    text: 'MENU',
    mediaId: 'm1',
    isReply: false
  };
  assert.deepEqual(instagramCommentEvents(direct), [event]);
  const changes = {
    object: 'instagram',
    entry: [
      {
        id: '17',
        changes: [
          { field: 'messages', value: {} },
          {
            field: 'comments',
            value: {
              comment_id: 'c1',
              parent_id: 'c0',
              from: { id: '5', username: 'ana' },
              text: 'MENU',
              media: { id: 'm1' }
            }
          }
        ]
      }
    ]
  };
  assert.deepEqual(instagramCommentEvents(changes), [
    { ...event, isReply: true }
  ]);
});

test('direct messages and broken calls have no comments', () => {
  assert.deepEqual(
    instagramCommentEvents({
      object: 'instagram',
      entry: [{ id: '17', messaging: [{ message: { mid: 'x' } }] }, null]
    }),
    []
  );
  assert.deepEqual(instagramCommentEvents(null), []);
  assert.deepEqual(
    instagramCommentEvents({
      object: 'instagram',
      entry: [{ id: '17', field: 'comments', value: { text: 'x' } }]
    }),
    []
  );
});

test('comment settings are off, with a limit, until the owner writes them', () => {
  assert.deepEqual(resolveCommentReply(null), {
    enabled: false,
    everyComment: false,
    keywords: [],
    message: '',
    publicReply: '',
    dailyLimit: COMMENT_DAILY_LIMIT_DEFAULT
  });
  const saved = resolveCommentReply({
    commentReply: { enabled: true, keywords: [' MENU ', 3, ''], dailyLimit: -1 }
  });
  assert.equal(saved.enabled, true);
  assert.deepEqual(saved.keywords, ['MENU']);
  assert.equal(saved.dailyLimit, COMMENT_DAILY_LIMIT_DEFAULT);
});
