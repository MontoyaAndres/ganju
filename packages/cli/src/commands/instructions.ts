import { readFile } from 'node:fs/promises';
import { text as readStream } from 'node:stream/consumers';

import * as constants from '@ganju/utils/cliConstants';

import { commandContext, onProject } from '../context.js';
import { CliError } from '../errors.js';
import { color, json as printJson, note, say, success } from '../output.js';

export interface InstructionsOptions {
  file?: string;
  clear?: boolean;
  json?: boolean;
}

const USAGE =
  'ganju instructions set --file bot.md   (or the text itself, in quotes)';
const MAX = constants.BOT_INSTRUCTIONS_MAX_LENGTH;

/** The text as the API would store it, or why it can't be. */
export const checkInstructions = (raw: string): string => {
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new CliError('The instructions are empty', {
      hint: 'To remove them on purpose: ganju instructions set --clear'
    });
  }
  if (text.length > MAX) {
    throw new CliError(
      `The instructions are ${text.length.toLocaleString('en')} characters, and the limit is ${MAX.toLocaleString('en')}`,
      {
        hint: 'Keep the rules here and put facts (prices, policies, hours) in a file: ganju resource add <file>'
      }
    );
  }
  return text;
};

const readText = async (
  inline: string | undefined,
  file: string | undefined
): Promise<string> => {
  if (inline !== undefined && file !== undefined) {
    throw new CliError('Pass the text or --file, not both', { hint: USAGE });
  }
  if (inline !== undefined) return inline;
  if (file === undefined) {
    throw new CliError('What should the instructions say?', { hint: USAGE });
  }
  if (file === '-') return readStream(process.stdin);
  try {
    return await readFile(file, 'utf8');
  } catch {
    throw new CliError(`Could not read ${file}`);
  }
};

const get = async (options: InstructionsOptions): Promise<void> => {
  const { api, projectPath } = await commandContext();
  const [project] =
    await api.request<{ botInstructions: string | null }[]>(projectPath);
  const text = project?.botInstructions || null;
  if (options.json) {
    printJson({ botInstructions: text });
    return;
  }
  if (!text) {
    note('This project has no bot instructions yet');
    note(color.gray(`  ganju instructions set --file bot.md${onProject()}`));
    return;
  }
  say(text);
  note(color.gray(`\n  ${text.length} of ${MAX} characters`));
};

const set = async (
  args: string[],
  options: InstructionsOptions
): Promise<void> => {
  if (args.length > 1) {
    throw new CliError('Put the text in quotes', { hint: USAGE });
  }
  if (options.clear && (args.length > 0 || options.file !== undefined)) {
    throw new CliError('--clear removes the instructions, so it takes no text');
  }
  const text = options.clear
    ? ''
    : checkInstructions(await readText(args[0], options.file));

  const { api, projectPath } = await commandContext();
  await api.request(`${projectPath}/bot-instructions`, {
    method: 'PUT',
    json: { botInstructions: text }
  });
  if (options.json) {
    printJson({ botInstructions: text || null });
    return;
  }
  success(
    text
      ? `saved the bot's instructions (${text.length} of ${MAX} characters)`
      : "removed the bot's instructions"
  );
  note(
    color.gray('  used from the next message, on every channel — no deploy')
  );
};

/** `ganju instructions` — how the bot is told to answer on its channels. */
export const instructions = async (
  positionals: string[],
  options: InstructionsOptions
): Promise<void> => {
  const [action, ...rest] = positionals;
  switch (action) {
    case 'get':
      return get(options);
    case 'set':
      return set(rest, options);
    default:
      throw new CliError(
        action
          ? `Unknown instructions command "${action}"`
          : 'Which instructions command?',
        { hint: 'ganju instructions get | set' }
      );
  }
};
