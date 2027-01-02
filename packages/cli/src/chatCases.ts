import { parse } from 'yaml';

import { CliError } from './errors.js';

export interface ChatAction {
  name: string;
  title: string;
  input: unknown;
  status: 'ran' | 'skipped' | 'asked';
  output: string | null;
  error: string | null;
  latencyMs: number;
}

export interface ChatReply {
  capped: boolean;
  text: string;
  files: string[];
  buttons: unknown;
  sources: string[];
  model: string | null;
  available: string[];
  actions: ChatAction[];
}

export interface ChatCase {
  name: string;
  send: string[];
  expect: {
    calls: string[];
    never_calls: string[];
    says: string[];
    never_says: string[];
    cites: string[];
  };
}

const EXPECTATIONS = [
  'calls',
  'never_calls',
  'says',
  'never_says',
  'cites'
] as const;

const FORMAT_HINT =
  'Each case has `send` (a message, or a list of them) and `expect` with calls, never_calls, says, never_says or cites.';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const listOf = (value: unknown, where: string): string[] => {
  const items = Array.isArray(value) ? value : [value];
  if (
    items.length === 0 ||
    items.some(item => typeof item !== 'string' || !item.trim())
  ) {
    throw new CliError(`${where} has to be text, or a list of texts`, {
      hint: FORMAT_HINT
    });
  }
  return items as string[];
};

/** The cases in a YAML or JSON file, or what is wrong with it. */
export const parseCases = (source: string): ChatCase[] => {
  let file: unknown;
  try {
    // Every value stays as written: read as a number, `says: 41.000` would
    // check for "41".
    file = parse(source, { schema: 'failsafe' });
  } catch (error) {
    throw new CliError(
      `The file is not valid YAML: ${(error as Error).message.split('\n')[0]}`
    );
  }
  const rows = isObject(file) ? file.cases : file;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new CliError('The file has no cases', { hint: FORMAT_HINT });
  }
  return rows.map((row: unknown, index) => {
    const where = `Case ${index + 1}`;
    if (!isObject(row) || row.send === undefined) {
      throw new CliError(`${where} has no \`send\``, { hint: FORMAT_HINT });
    }
    const expected = row.expect;
    if (!isObject(expected) || Object.keys(expected).length === 0) {
      throw new CliError(`${where} has no \`expect\`, so it checks nothing`, {
        hint: FORMAT_HINT
      });
    }
    const unknown = [
      ...Object.keys(row).filter(
        key => !['name', 'send', 'expect'].includes(key)
      ),
      ...Object.keys(expected).filter(
        key => !(EXPECTATIONS as readonly string[]).includes(key)
      )
    ];
    if (unknown.length > 0) {
      throw new CliError(`${where} has an unknown key: ${unknown.join(', ')}`, {
        hint: FORMAT_HINT
      });
    }
    const send = listOf(row.send, `${where}, send`);
    const list = (key: (typeof EXPECTATIONS)[number]) =>
      expected[key] === undefined
        ? []
        : listOf(expected[key], `${where}, ${key}`);
    return {
      name: typeof row.name === 'string' && row.name ? row.name : send[0],
      send,
      expect: {
        calls: list('calls'),
        never_calls: list('never_calls'),
        says: list('says'),
        never_says: list('never_says'),
        cites: list('cites')
      }
    };
  });
};

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/** Contains, whatever the case and accents; `/…/` is a regular expression. */
export const mentions = (text: string, wanted: string): boolean => {
  const pattern = /^\/(.+)\/([a-z]*)$/s.exec(wanted);
  if (!pattern) return plain(text).includes(plain(wanted));
  try {
    return new RegExp(pattern[1], pattern[2] || 'i').test(text);
  } catch {
    throw new CliError(`${wanted} is not a valid regular expression`);
  }
};

/** What a case expected and didn't get, in words; empty when it passed. */
export const failuresOf = (
  expect: ChatCase['expect'],
  replies: ChatReply[]
): string[] => {
  const failures: string[] = [];
  const last = replies[replies.length - 1];
  const called = new Set(
    replies.flatMap(reply => reply.actions.map(action => action.name))
  );
  const available = new Set([
    ...called,
    ...replies.flatMap(reply => reply.available)
  ]);
  // Unknown when no turn reached the model (a fixed reply, for one).
  const listed = replies.some(reply => reply.available.length > 0);
  if (!listed) available.clear();
  for (const name of [...expect.calls, ...expect.never_calls]) {
    // A typo in never_calls would otherwise always pass.
    if (listed && !available.has(name)) {
      failures.push(`the bot has no action "${name}"`);
    }
  }
  for (const name of expect.calls) {
    if ((!listed || available.has(name)) && !called.has(name)) {
      failures.push(
        `didn't call ${name} (called: ${[...called].join(', ') || 'nothing'})`
      );
    }
  }
  for (const name of expect.never_calls) {
    if (called.has(name)) failures.push(`called ${name}`);
  }
  for (const wanted of expect.says) {
    if (!last || !mentions(last.text, wanted)) {
      failures.push(`the last reply doesn't say "${wanted}"`);
    }
  }
  for (const unwanted of expect.never_says) {
    if (replies.some(reply => mentions(reply.text, unwanted))) {
      failures.push(`said "${unwanted}"`);
    }
  }
  const cited = [...new Set(replies.flatMap(reply => reply.sources))];
  for (const source of expect.cites) {
    if (!cited.some(title => mentions(title, source))) {
      failures.push(
        `didn't cite "${source}" (cited: ${cited.join(', ') || 'nothing'})`
      );
    }
  }
  return failures;
};
