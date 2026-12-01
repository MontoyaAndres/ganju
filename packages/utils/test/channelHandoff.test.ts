// Who answers a chat: the bot, or a person on the team who wrote in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { checkWhatsappTemplate } from '../src/whatsappTemplates.ts';
import {
  HANDOFF_ALERT_TEMPLATE_NAME,
  HANDOFF_ALERT_TEMPLATES,
  resolveAlertNumbers,
  resolveTeamNumbers,
  resolveOwnTeamNumbers,
  isTeamNumber,
  HANDBACK_AFTER_HOURS_DEFAULT,
  HANDOFF_SUMMARY_MAX,
  parseHandoffArgs,
  readHandoff,
  resolveHandoffEnabled,
  isHandbackKeyword,
  isHumanHandling,
  resolveHandbackAfterHours
} from '../src/channelHandoff.ts';
import { whatsappEchoes, whatsappIdVariants } from '../src/whatsappWebhook.ts';

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-11-27T12:00:00Z');

test('the bot has a chat no person wrote in', () => {
  assert.equal(isHumanHandling(null, null, NOW), false);
});

test('a person keeps the chat until the handback hours pass', () => {
  const at = new Date(NOW - (HANDBACK_AFTER_HOURS_DEFAULT - 1) * HOUR);
  assert.equal(isHumanHandling(at, null, NOW), true);
  const old = new Date(NOW - (HANDBACK_AFTER_HOURS_DEFAULT + 1) * HOUR);
  assert.equal(isHumanHandling(old, null, NOW), false);
});

test("the channel's own handback hours apply, and a bad value takes the default", () => {
  const at = new Date(NOW - 3 * HOUR).toISOString();
  assert.equal(isHumanHandling(at, { handbackAfterHours: 2 }, NOW), false);
  assert.equal(isHumanHandling(at, { handbackAfterHours: 4 }, NOW), true);
  assert.equal(
    resolveHandbackAfterHours({ handbackAfterHours: -1 }),
    HANDBACK_AFTER_HOURS_DEFAULT
  );
});

test('the handback keyword matches alone, in any case', () => {
  assert.equal(isHandbackKeyword(' #BOT ', null), true);
  assert.equal(isHandbackKeyword('#bot please', null), false);
  assert.equal(isHandbackKeyword('listo', { handbackKeyword: 'Listo' }), true);
});

const OWN = '1467707216416486';

const echoChange = (to: string, echoes: unknown[]) => ({
  field: 'smb_message_echoes',
  value: { metadata: { phone_number_id: to }, message_echoes: echoes }
});

test('every kind of message the team sends is read, for this number only', () => {
  const payload = {
    entry: [
      {
        id: 'waba',
        changes: [
          echoChange('other', [
            { id: 'wamid.x', to: '57300', type: 'text', text: { body: 'no' } }
          ]),
          echoChange(OWN, [
            {
              id: 'wamid.a',
              to: '57300',
              type: 'text',
              text: { body: 'Hola' }
            },
            { id: 'wamid.b', to: '57300', type: 'image', image: {} },
            {
              id: 'wamid.c',
              to: '57300',
              type: 'document',
              document: { caption: 'Cotización' }
            },
            { id: 'wamid.d', to: '57300', type: 'revoke', revoke: {} },
            { id: 'wamid.f', to: '57300', type: 'audio', audio: {} },
            { id: 'wamid.e', type: 'text', text: { body: 'no customer' } }
          ])
        ]
      }
    ]
  };
  assert.deepEqual(whatsappEchoes(payload, OWN), [
    { id: 'wamid.a', to: '57300', text: 'Hola' },
    { id: 'wamid.b', to: '57300', text: '[image]' },
    { id: 'wamid.c', to: '57300', text: 'Cotización' },
    { id: 'wamid.f', to: '57300', text: '[audio]' }
  ]);
});

test('inbound messages are not echoes', () => {
  const payload = {
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: OWN },
              messages: [{ id: 'wamid.in', from: '57300' }]
            }
          }
        ]
      }
    ]
  };
  assert.deepEqual(whatsappEchoes(payload, OWN), []);
});

test('a WhatsApp number is found under the spellings Meta mixes', () => {
  assert.deepEqual(whatsappIdVariants('5215512345678'), [
    '5215512345678',
    '525512345678'
  ]);
  assert.deepEqual(whatsappIdVariants('525512345678'), [
    '525512345678',
    '5215512345678'
  ]);
  assert.deepEqual(whatsappIdVariants('5491123456789'), [
    '5491123456789',
    '541123456789'
  ]);
  assert.deepEqual(whatsappIdVariants('5511912345678'), [
    '5511912345678',
    '551112345678'
  ]);
  assert.deepEqual(whatsappIdVariants('573102914153'), ['573102914153']);
});

test('the bot hands off only when the owner turned it on', () => {
  assert.equal(resolveHandoffEnabled(null), false);
  assert.equal(resolveHandoffEnabled({ handoff: 'yes' }), false);
  assert.equal(resolveHandoffEnabled({ handoff: true }), true);
});

test('a handoff needs a summary, kept to its limit', () => {
  assert.equal(parseHandoffArgs({ reason: 'price' }), null);
  assert.equal(parseHandoffArgs({ summary: '   ' }), null);
  assert.deepEqual(parseHandoffArgs({ summary: ' Wants a tow ' }), {
    summary: 'Wants a tow',
    reason: null
  });
  const long = parseHandoffArgs({ summary: 'x'.repeat(5000), reason: 'r' });
  assert.equal(long?.summary.length, HANDOFF_SUMMARY_MAX);
  assert.equal(long?.reason, 'r');
});

test("the conversation's handoff is read back, or nothing", () => {
  assert.equal(readHandoff(null), null);
  assert.equal(readHandoff({ handoff: { summary: 'no date' } }), null);
  assert.deepEqual(
    readHandoff({
      handoff: { at: '2026-11-30T12:00:00Z', summary: 'Tow from Cali' }
    }),
    { at: '2026-11-30T12:00:00Z', summary: 'Tow from Cali', reason: null }
  );
});

test('alert numbers are kept as digits, without repeats or junk', () => {
  assert.deepEqual(resolveAlertNumbers(null), []);
  assert.deepEqual(
    resolveAlertNumbers({
      alertNumbers: [
        '+57 300 123 4567',
        '573001234567',
        '12',
        7,
        '+1 (512) 555-0100'
      ]
    }),
    ['573001234567', '15125550100']
  );
});

test("Ganju's alert template passes Meta's rules in every language", () => {
  for (const template of HANDOFF_ALERT_TEMPLATES) {
    assert.deepEqual(
      checkWhatsappTemplate({
        name: HANDOFF_ALERT_TEMPLATE_NAME,
        language: template.language,
        category: 'UTILITY',
        body: template.body,
        examples: [...template.examples]
      }),
      []
    );
  }
});

test('team numbers include the alert numbers and match any spelling', () => {
  const config = {
    handoff: true,
    teamNumbers: ['+52 1 55 1234 5678'],
    alertNumbers: ['+57 300 123 4567']
  };
  assert.deepEqual(resolveTeamNumbers(config).sort(), [
    '5215512345678',
    '573001234567'
  ]);
  assert.equal(isTeamNumber(config, ['525512345678', '5215512345678']), true);
  assert.equal(isTeamNumber(config, ['573001234567']), true);
  assert.equal(isTeamNumber(config, ['573009999999']), false);
  assert.deepEqual(resolveOwnTeamNumbers(config), ['5215512345678']);
  // With handoff off the alert field is hidden, so its numbers aren't team.
  assert.equal(
    isTeamNumber({ ...config, handoff: false }, ['573001234567']),
    false
  );
});
