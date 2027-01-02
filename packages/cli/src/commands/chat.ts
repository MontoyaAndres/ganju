import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';

import type { ChatAction, ChatReply } from '../chatCases.js';
import { commandContext, type CommandContext } from '../context.js';
import { CliError, isApiError } from '../errors.js';
import {
  color,
  fail,
  formatDuration,
  json as printJson,
  note,
  say,
  success,
  warn
} from '../output.js';
import { patiently } from '../patiently.js';

export interface ChatOptions {
  file?: string;
  allowWrites?: boolean;
  json?: boolean;
}

type Send = (text: string) => Promise<ChatReply>;

/** A new customer writing to the bot; each conversation starts from nothing. */
const conversation = (
  { api, projectPath }: CommandContext,
  allowWrites: boolean
): Send => {
  const session = randomUUID();
  return async text => {
    const reply = await patiently(() =>
      api.request<ChatReply>(`${projectPath}/builder/chat`, {
        method: 'POST',
        json: { session, text, dryRun: !allowWrites }
      })
    ).catch(error => {
      if (isApiError(error) && error.status === 404) {
        throw new CliError('This Ganju API does not have `ganju chat` yet', {
          hint: 'Nothing was sent to the bot. Update the deployment first.'
        });
      }
      if (isApiError(error) && error.status === 502) {
        throw new CliError('The bot could not answer', {
          hint: "Usually its model refused: check the model's key in the app, under Settings."
        });
      }
      throw error;
    });
    if (reply.capped) {
      throw new CliError('The organization is out of messages', {
        hint: 'Check its plan in the app, under Settings → Billing & plan.'
      });
    }
    return reply;
  };
};

const STATUS: Record<ChatAction['status'], string> = {
  ran: color.green('ran'),
  skipped: color.yellow('would have run'),
  asked: color.yellow('asks the customer first')
};

const oneLine = (value: unknown, max: number): string => {
  const text = (
    typeof value === 'string' ? value : (JSON.stringify(value) ?? '')
  )
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

const printActions = (actions: ChatAction[]): void => {
  for (const action of actions) {
    note(
      `  ${color.gray('›')} ${action.name} ${STATUS[action.status]}${
        action.status === 'ran'
          ? color.gray(` ${formatDuration(action.latencyMs)}`)
          : ''
      }`
    );
    note(color.gray(`    in:  ${oneLine(action.input, 300)}`));
    if (action.error)
      note(color.red(`    error: ${oneLine(action.error, 300)}`));
    else if (action.output) {
      note(color.gray(`    out: ${oneLine(action.output, 300)}`));
    }
  }
};

const printReply = (reply: ChatReply): void => {
  printActions(reply.actions);
  say(reply.text);
  if (reply.files.length > 0) {
    note(color.gray(`  sends: ${reply.files.join(', ')}`));
  }
  if (reply.sources.length > 0) {
    note(color.gray(`  cites: ${reply.sources.join(', ')}`));
  }
};

const modeNote = (allowWrites: boolean): void => {
  if (allowWrites) {
    warn('actions run for real: what the bot saves or sends is saved and sent');
  } else {
    note(
      color.gray(
        '  only actions that read will run; --allow-writes runs them all'
      )
    );
  }
};

const interactive = async (send: Send, allowWrites: boolean): Promise<void> => {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new CliError('What should be sent to the bot?', {
      hint: 'ganju chat "Are you open today?"   (or --file cases.yaml)'
    });
  }
  note('Write as a customer would. Ctrl+C to leave.');
  modeNote(allowWrites);
  const input = createInterface({
    input: process.stdin,
    output: process.stderr
  });
  // Ctrl+C or Ctrl+D while it waits for a line.
  const left = new Promise<null>(resolve =>
    input.once('close', () => resolve(null))
  );
  try {
    for (;;) {
      const line = await Promise.race([
        input.question(`\n${color.bold('you')} › `).catch(() => null),
        left
      ]);
      if (line === null) break;
      if (!line.trim()) continue;
      try {
        printReply(await send(line.trim()));
      } catch (error) {
        if (!(error instanceof CliError)) throw error;
        fail(error.message);
        if (error.hint) note(`  ${error.hint}`);
      }
    }
  } finally {
    input.close();
  }
};

const runCases = async (file: string, options: ChatOptions): Promise<void> => {
  const source = await readFile(file, 'utf8').catch(() => {
    throw new CliError(`Could not read ${file}`);
  });
  const { failuresOf, parseCases } = await import('../chatCases.js');
  const cases = parseCases(source);
  const context = await commandContext();
  const allowWrites = options.allowWrites === true;
  if (!options.json) modeNote(allowWrites);

  const results = [];
  for (const item of cases) {
    const send = conversation(context, allowWrites);
    const replies: ChatReply[] = [];
    let failures: string[];
    try {
      for (const text of item.send) replies.push(await send(text));
      failures = failuresOf(item.expect, replies);
    } catch (error) {
      // One turn that fails is one failed case; the rest still run.
      if (!(error instanceof CliError)) throw error;
      failures = [`message ${replies.length + 1}: ${error.message}`];
    }
    results.push({
      name: item.name,
      passed: failures.length === 0,
      failures,
      turns: replies.map((reply, i) => ({
        sent: item.send[i],
        reply: reply.text,
        actions: reply.actions,
        sources: reply.sources
      }))
    });
    if (options.json) continue;
    if (failures.length === 0) {
      success(item.name);
      continue;
    }
    fail(item.name);
    for (const failure of failures) note(`  ${failure}`);
    const last = replies[replies.length - 1];
    if (last) note(color.gray(`  last reply: ${oneLine(last.text, 400)}`));
  }

  const passed = results.filter(result => result.passed).length;
  if (options.json) {
    printJson({ passed, total: results.length, cases: results });
  } else {
    note(`\n${passed} of ${results.length} passed`);
  }
  if (passed < results.length) process.exitCode = 1;
};

/**
 * `ganju chat` — talk to the bot as a customer would, with the instructions,
 * knowledge, actions and model its first channel uses.
 *
 * Nothing is written unless asked: the API holds back every action that isn't
 * marked as only reading, and says which ones those were.
 */
export const chat = async (
  messages: string[],
  options: ChatOptions
): Promise<void> => {
  if (options.file !== undefined) {
    if (messages.length > 0) {
      throw new CliError('Pass messages or --file, not both');
    }
    return runCases(options.file, options);
  }

  const allowWrites = options.allowWrites === true;
  const send = conversation(await commandContext(), allowWrites);
  if (messages.length === 0) return interactive(send, allowWrites);

  const turns = [];
  if (!options.json) modeNote(allowWrites);
  for (const text of messages) {
    const reply = await send(text);
    turns.push({
      sent: text,
      reply: reply.text,
      model: reply.model,
      actions: reply.actions,
      sources: reply.sources,
      files: reply.files
    });
    if (options.json) continue;
    note(`\n${color.bold('you')} › ${text}`);
    printReply(reply);
  }
  if (options.json) printJson(turns);
};
