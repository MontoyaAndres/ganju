import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';

import * as constants from '@ganju/utils/cliConstants';

import { commandContext, type CommandContext } from '../context.js';
import { CliError, isApiError } from '../errors.js';
import {
  color,
  formatBytes,
  json as printJson,
  note,
  step,
  success,
  table,
  warn
} from '../output.js';
import {
  dashboardUriOf,
  isSearchable,
  mimeTypeOf,
  stemOf,
  titleOf,
  uriOf
} from '../resourceFile.js';
import { confirmDestructive } from './data/shared.js';

export interface ResourceOptions {
  title?: string;
  description?: string;
  replace?: boolean;
  maxPages?: string;
  maxDepth?: string;
  wait?: boolean;
  yes?: boolean;
  json?: boolean;
}

export interface ResourceRow {
  id: string;
  title: string;
  uri: string;
  description: string | null;
  sourceType: string;
  status: string;
  mimeType: string | null;
  size: number | null;
  fileName?: string | null;
  childResourceCount: number | null;
  createdAt: string;
}

const SOURCE_LABEL: Record<string, string> = {
  FILE: 'file',
  WEBSITE: 'website',
  GOOGLE_DRIVE_FOLDER: 'Google Drive',
  ONE_DRIVE_FOLDER: 'OneDrive',
  CUSTOM_CODE: 'function'
};

// The dashboard's words for the three states.
const STATUS_LABEL: Record<string, string> = {
  PENDING: color.yellow('indexing'),
  COMPLETED: color.green('ready'),
  FAILED: color.red('failed')
};

const POLL_MS = 3000;
const WAIT_LIMIT_MS = 15 * 60 * 1000;
const MAX_RATE_LIMIT_WAITS = 5;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// A 429 means the request never ran, so a long batch waits instead of
// stopping halfway.
const patiently = async <T>(send: () => Promise<T>): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (
        !isApiError(error) ||
        error.status !== 429 ||
        attempt > MAX_RATE_LIMIT_WAITS
      ) {
        throw error;
      }
      const seconds = error.retryAfter ?? 60;
      warn(`rate limited; waiting ${seconds}s before going on`);
      await new Promise(resolve => setTimeout(resolve, seconds * 1000));
    }
  }
};

// Without the stored text and the internal columns, which the API also sends.
const publicRow = (row: ResourceRow): ResourceRow => ({
  id: row.id,
  title: row.title,
  uri: row.uri,
  description: row.description,
  sourceType: row.sourceType,
  status: row.status,
  mimeType: row.mimeType,
  size: row.size,
  childResourceCount: row.childResourceCount,
  createdAt: row.createdAt
});

const listResources = ({ api, artifactPath }: CommandContext) =>
  patiently(() => api.request<ResourceRow[]>(`${artifactPath}/resource`));

const list = async (options: ResourceOptions): Promise<void> => {
  const rows = (await listResources(await commandContext())).sort((a, b) =>
    a.title.localeCompare(b.title)
  );
  if (options.json) {
    printJson(rows.map(publicRow));
    return;
  }
  if (rows.length === 0) {
    note('This project has no knowledge yet');
    note(color.gray('  ganju resource add <file>'));
    return;
  }
  table([
    ['TITLE', 'SOURCE', 'STATUS', 'SIZE', 'URI'].map(color.gray),
    ...rows.map(row => [
      row.title,
      SOURCE_LABEL[row.sourceType] ?? row.sourceType.toLowerCase(),
      STATUS_LABEL[row.status] ?? row.status.toLowerCase(),
      row.childResourceCount
        ? `${row.childResourceCount} inside`
        : row.size
          ? formatBytes(row.size)
          : '',
      row.uri
    ])
  ]);
};

const checkTitle = (title: string): string => {
  const trimmed = title.trim();
  if (trimmed.length < 3 || trimmed.length > 200) {
    throw new CliError(`The title "${trimmed}" has to be 3 to 200 characters`, {
      hint: 'Pass another one with --title.'
    });
  }
  return trimmed;
};

// One list request a round, however many are waited for.
const waitUntilReady = async (
  context: CommandContext,
  rows: ResourceRow[]
): Promise<ResourceRow[]> => {
  step(`waiting for ${rows.length === 1 ? 'it' : 'them'} to be indexed`);
  const deadline = Date.now() + WAIT_LIMIT_MS;
  const ids = new Set(rows.map(row => row.id));
  for (;;) {
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
    const current = (await listResources(context)).filter(row =>
      ids.has(row.id)
    );
    if (!current.some(row => row.status === 'PENDING')) return current;
    if (Date.now() > deadline) {
      throw new CliError('Still indexing after 15 minutes', {
        hint: 'It goes on without this command. Check it with `ganju resource list`.'
      });
    }
  }
};

const finish = async (
  context: CommandContext,
  added: ResourceRow[],
  options: ResourceOptions
): Promise<void> => {
  const rows = options.wait ? await waitUntilReady(context, added) : added;
  const failed = rows.filter(row => row.status === 'FAILED');
  if (options.json) {
    printJson(rows.map(publicRow));
  } else if (options.wait) {
    for (const row of rows) {
      if (row.status !== 'FAILED')
        success(`${color.bold(row.title)} is ready to search`);
    }
  } else {
    note(
      color.gray(
        '  indexing now — `ganju resource list` shows when it’s ready, or add --wait'
      )
    );
  }
  if (failed.length > 0) {
    throw new CliError(
      `Could not index ${failed.map(row => row.title).join(', ')}`,
      { hint: 'Check that it opens and has text in it, then add it again.' }
    );
  }
};

interface LocalFile {
  path: string;
  name: string;
  title: string;
  uri: string;
  mimeType: string;
  size: number;
}

const inspect = async (path: string, title?: string): Promise<LocalFile> => {
  const info = await stat(path).catch(() => null);
  if (!info) throw new CliError(`There is no file at ${path}`);
  if (!info.isFile()) {
    throw new CliError(`${path} is not a file`, {
      hint: 'Name the files, or let the shell do it: ganju resource add docs/*.md'
    });
  }
  if (info.size === 0) throw new CliError(`${path} is empty`);
  if (info.size > constants.MAX_FILE_SIZE) {
    throw new CliError(
      `${path} is ${formatBytes(info.size)}, and the limit is ${formatBytes(constants.MAX_FILE_SIZE)}`
    );
  }
  // Its URI comes from the name, and two such files would share one.
  if (!/[\p{L}\p{N}]/u.test(stemOf(path))) {
    throw new CliError(`${path} has no letters or numbers in its name`, {
      hint: 'Rename it: the name becomes its URI.'
    });
  }
  return {
    path,
    name: basename(path),
    title: title ?? titleOf(path),
    uri: uriOf(path),
    mimeType: mimeTypeOf(path),
    size: info.size
  };
};

const upload = async (
  { api, artifactPath }: CommandContext,
  id: string,
  file: LocalFile
): Promise<ResourceRow> => {
  const bytes = new Uint8Array(await readFile(file.path));
  return patiently(() =>
    api.request<ResourceRow>(`${artifactPath}/resource/${id}/upload`, {
      method: 'POST',
      headers: {
        'content-type': file.mimeType,
        'x-file-name': encodeURIComponent(file.name)
      },
      body: bytes
    })
  );
};

const create = async (
  context: CommandContext,
  file: LocalFile,
  description?: string
): Promise<ResourceRow> => {
  const { api, artifactPath } = context;
  const row = await patiently(() =>
    api.request<ResourceRow>(`${artifactPath}/resource`, {
      method: 'POST',
      json: {
        title: file.title,
        uri: file.uri,
        description,
        mimeType: file.mimeType,
        size: file.size,
        fileName: file.name
      }
    })
  ).catch(error => {
    // The list only shows the top level; a page of a website can hold it too.
    if (isApiError(error) && /must be unique/i.test(error.message)) {
      throw new CliError(
        `${file.uri} is already used by something inside a website or folder`,
        { hint: 'Rename the file: the name becomes its URI.' }
      );
    }
    throw error;
  });
  try {
    return await upload(context, row.id, file);
  } catch (error) {
    // The row was made for this file; without it, it would sit there empty.
    await api
      .request(`${artifactPath}/resource/${row.id}`, { method: 'DELETE' })
      .catch(() => undefined);
    throw error;
  }
};

/**
 * The resource a file would replace: the one with its URI, or the one the
 * dashboard made from a file of the same name.
 */
export const existingFor = (
  rows: ResourceRow[],
  file: { path: string; name: string; uri: string }
): ResourceRow | undefined =>
  rows.find(row => row.uri === file.uri) ??
  rows.find(
    row =>
      row.uri === dashboardUriOf(file.path) &&
      row.sourceType === 'FILE' &&
      row.fileName === file.name
  );

const add = async (
  paths: string[],
  options: ResourceOptions
): Promise<void> => {
  if (paths.length === 0) {
    throw new CliError('Which file?', {
      hint: 'ganju resource add menu.pdf   (several work too: docs/*.md)'
    });
  }
  const url = paths.find(path => /^https?:\/\//i.test(path));
  if (url) {
    throw new CliError(`${url} is a website, not a file`, {
      hint: `ganju resource add-site ${url}`
    });
  }
  if (paths.length > 1 && (options.title || options.description)) {
    throw new CliError('--title and --description are for one file at a time');
  }

  // Everything is checked before anything is uploaded.
  const files: LocalFile[] = [];
  for (const path of paths) files.push(await inspect(path, options.title));
  const seen = new Map<string, string>();
  for (const file of files) {
    const other = seen.get(file.uri);
    if (other) {
      throw new CliError(
        `${other} and ${file.path} would both be ${file.uri}`,
        { hint: 'Rename one of them: the URI comes from the file name.' }
      );
    }
    seen.set(file.uri, file.path);
  }

  const context = await commandContext();
  const rows = await listResources(context);
  const existing = new Map(
    files.map(file => [file.uri, existingFor(rows, file)])
  );
  const taken = files.filter(file => existing.get(file.uri));
  for (const file of taken) {
    const row = existing.get(file.uri)!;
    if (row.sourceType !== 'FILE') {
      throw new CliError(
        `${file.name} has the URI of "${row.title}", which is not an uploaded file (${SOURCE_LABEL[row.sourceType] ?? row.sourceType})`,
        { hint: 'Rename the file: the name becomes its URI.' }
      );
    }
  }
  if (taken.length > 0 && !options.replace) {
    throw new CliError(
      `Already in the project's knowledge: ${taken.map(file => file.name).join(', ')}`,
      { hint: 'Add --replace to update what is there with this file.' }
    );
  }
  if (taken.length > 0 && (options.title || options.description)) {
    throw new CliError(
      '--replace updates the file and keeps its title and description',
      { hint: 'Change those in the app, under Knowledge → Resources.' }
    );
  }
  for (const file of files) {
    if (!existing.get(file.uri)) checkTitle(file.title);
  }

  const added: ResourceRow[] = [];
  try {
    for (const file of files) {
      const current = existing.get(file.uri);
      const row = current
        ? await upload(context, current.id, file)
        : await create(context, file, options.description);
      added.push(row);
      success(
        `${current ? 'replaced' : 'added'} ${color.bold(row.title)} ${color.gray(`${row.uri}, ${formatBytes(file.size)}`)}`
      );
      if (!isSearchable(file.mimeType)) {
        warn(
          `the bot can send ${file.name}, but not read it: only its title and description are searched`
        );
      }
    }
  } catch (error) {
    if (added.length > 0) {
      if (options.json) printJson(added.map(publicRow));
      warn(
        `stopped at file ${added.length + 1} of ${files.length}; the ones before it are in. Run it again with --replace once this is fixed.`
      );
    }
    throw error;
  }
  await finish(context, added, options);
};

const wholeNumber = (
  value: string | undefined,
  flag: string,
  min: number,
  max: number,
  fallback: number
): number => {
  if (value === undefined) return fallback;
  const number = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!(number >= min && number <= max)) {
    throw new CliError(
      `${flag} is ${min} to ${max.toLocaleString('en')}, not "${value}"`
    );
  }
  return number;
};

const addSite = async (
  args: string[],
  options: ResourceOptions
): Promise<void> => {
  const usage = 'ganju resource add-site https://example.com';
  if (args.length !== 1) {
    throw new CliError(
      args.length ? 'One website at a time' : 'Which website?',
      {
        hint: usage
      }
    );
  }
  const url = URL.canParse(args[0]) ? new URL(args[0]) : null;
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new CliError(`"${args[0]}" is not a web address`, {
      hint: `It starts with https://, like: ${usage}`
    });
  }
  const crawlConfig = {
    maxPages: wholeNumber(
      options.maxPages,
      '--max-pages',
      1,
      constants.CRAWL_MAX_PAGES_LIMIT,
      constants.CRAWL_DEFAULT_MAX_PAGES
    ),
    maxDepth: wholeNumber(
      options.maxDepth,
      '--max-depth',
      0,
      constants.CRAWL_MAX_DEPTH_LIMIT,
      constants.CRAWL_DEFAULT_MAX_DEPTH
    )
  };
  const title = checkTitle(options.title ?? url.hostname);

  const context = await commandContext();
  const row = await context.api.request<ResourceRow>(
    `${context.artifactPath}/resource`,
    {
      method: 'POST',
      json: {
        sourceType: 'WEBSITE',
        title,
        uri: args[0],
        description: options.description,
        crawlConfig
      }
    }
  );
  success(
    `crawling ${color.bold(row.title)} ${color.gray(`up to ${crawlConfig.maxPages} pages`)}`
  );
  await finish(context, [row], options);
};

/** The one resource a title, URI or id names. */
export const matchResource = (
  rows: ResourceRow[],
  name: string
): ResourceRow => {
  const exact = rows.find(row => row.id === name || row.uri === name);
  if (exact) return exact;
  const titled = rows.filter(row => row.title === name);
  if (titled.length === 1) return titled[0];
  if (titled.length > 1) {
    throw new CliError(`${titled.length} resources are called "${name}"`, {
      hint: `Use the id:\n  ${titled.map(row => `${row.id}  ${row.uri}`).join('\n  ')}`
    });
  }
  throw new CliError(`There is no resource "${name}"`, {
    hint: 'Run `ganju resource list` to see them. A page inside a website or folder is removed by its id.'
  });
};

const remove = async (
  args: string[],
  options: ResourceOptions
): Promise<void> => {
  if (args.length !== 1) {
    throw new CliError(
      args.length ? 'One resource at a time' : 'Which resource?',
      { hint: 'ganju resource rm "<title, URI or id>"' }
    );
  }
  const context = await commandContext();
  const { api, artifactPath } = context;
  const rows = await listResources(context);
  // Anything inside a website or folder is not in the list, but has an id.
  const nested = UUID.test(args[0]) && !rows.some(row => row.id === args[0]);
  const row = nested
    ? await api.request<ResourceRow>(`${artifactPath}/resource/${args[0]}`)
    : matchResource(rows, args[0]);
  const path = `${artifactPath}/resource/${row.id}`;

  const { links } = await api.request<{
    links: { table: string; column: string; rows: number }[];
  }>(`${path}/data-links`);
  for (const link of links) {
    warn(
      `${link.rows} row${link.rows === 1 ? '' : 's'} in ${link.table}.${link.column} link${link.rows === 1 ? 's' : ''} to it`
    );
  }
  await confirmDestructive(
    options,
    `remove "${row.title}"${row.childResourceCount ? ` and the ${row.childResourceCount} inside it` : ''}`
  );
  await api.request(path, { method: 'DELETE' });
  if (options.json) {
    printJson({ id: row.id, uri: row.uri });
    return;
  }
  success(`removed ${color.bold(row.title)}`);
};

/** `ganju resource` — the project's knowledge: what the bot can search. */
export const resource = async (
  positionals: string[],
  options: ResourceOptions
): Promise<void> => {
  const [action, ...rest] = positionals;
  switch (action) {
    case 'list':
    case 'ls':
      return list(options);
    case 'add':
      return add(rest, options);
    case 'add-site':
      return addSite(rest, options);
    case 'rm':
    case 'remove':
    case 'delete':
      return remove(rest, options);
    default:
      throw new CliError(
        action
          ? `Unknown resource command "${action}"`
          : 'Which resource command?',
        { hint: 'ganju resource list | add | add-site | rm' }
      );
  }
};
