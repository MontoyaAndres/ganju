import { commandContext } from '../context.js';
import { CliError } from '../errors.js';
import { color, json as printJson, note, success } from '../output.js';

const USAGE = 'ganju project rename "Support bot"';

/** The name as the API would store it, or why it can't be. */
export const checkProjectName = (raw: string): string => {
  const name = raw.trim();
  if (name.length < 3 || name.length > 100) {
    throw new CliError("A project's name is 3 to 100 characters", {
      hint: USAGE
    });
  }
  return name;
};

const rename = async (
  args: string[],
  flags: { json?: boolean }
): Promise<void> => {
  if (args.length !== 1) {
    throw new CliError(
      args.length ? 'Put the name in quotes' : 'What is the new name?',
      { hint: USAGE }
    );
  }
  const name = checkProjectName(args[0]);

  const { api, projectPath } = await commandContext();
  const [before] = await api.request<{ name: string }[]>(projectPath);
  if (!before) throw new CliError('The linked project no longer exists');
  await api.request(projectPath, { method: 'PUT', json: { name } });
  if (flags.json) {
    printJson({ name, previousName: before.name });
    return;
  }
  success(`renamed ${before.name} to ${color.bold(name)}`);
  note(color.gray('  its MCP address stays the same'));
};

/** `ganju project` — the linked project itself. */
export const project = async (
  positionals: string[],
  flags: { json?: boolean }
): Promise<void> => {
  const [sub, ...rest] = positionals;
  if (sub === 'rename') return rename(rest, flags);
  throw new CliError(
    sub ? `Unknown project command "${sub}"` : 'Which project command?',
    { hint: USAGE }
  );
};
