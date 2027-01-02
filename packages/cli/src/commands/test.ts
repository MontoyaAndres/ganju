import { readFile } from 'node:fs/promises';

import type { ApiClient } from '../api.js';
import { bundleProject } from '../bundle.js';
import { commandContext, onProject } from '../context.js';
import { CliError } from '../errors.js';
import {
  color,
  formatDuration,
  json as printJson,
  note,
  say,
  step,
  success,
  fail,
  warn
} from '../output.js';
import { confirm } from '../prompt.js';
import {
  buildConfig,
  buildManifest,
  readTools,
  type LoadedProject
} from '../project.js';

interface VersionRow {
  id: string;
  version: number;
  status: string;
}

interface VersionList {
  activeVersionId: string | null;
  versions: VersionRow[];
}

interface TestResult {
  ran: boolean;
  output?: unknown;
  error?: string | null;
  logs?: string[];
  durationMs?: number;
  inputViolations?: SchemaViolation[];
  outputViolations?: SchemaViolation[];
}

/**
 * One reason a value did not match a schema, as the server reports it.
 *
 * The path is the useful half — `orderId` rather than "Required" on its own —
 * so it is a pair rather than a sentence, and printing the pair as-is is what
 * turned it into `[object Object]` the first time this ran for real.
 */
interface SchemaViolation {
  path?: string;
  message?: string;
}

const describeViolation = (violation: SchemaViolation): string =>
  violation.path
    ? `${violation.path}: ${violation.message ?? ''}`
    : (violation.message ?? String(violation));

/**
 * `ganju test` — run one tool against a sample input without putting it in front
 * of anyone.
 *
 * The server deploys the version to a preview script nothing dispatches to,
 * calls it once, and deletes it. So this is the real thing: real connections,
 * real secrets, real egress rules — and the live version keeps serving clients
 * the whole time.
 *
 * By default it tests the code in front of you, which means uploading it first:
 * a draft is created and the bundle attached, exactly as `ganju deploy --draft`
 * would, and nothing is published. That draft is removed when the run ends,
 * unless `--keep-draft`. `--version` skips all of that and tests one that
 * already exists.
 */
export const test = async (
  toolName: string | undefined,
  flags: {
    input?: string;
    inputFile?: string;
    version?: string;
    json?: boolean;
    yes?: boolean;
    keepDraft?: boolean;
  }
): Promise<void> => {
  if (!toolName) {
    throw new CliError('Which tool should be tested?', {
      hint: 'ganju test <tool> --input \'{"orderId":"A-1"}\''
    });
  }

  const { project, api, artifactPath } = await commandContext();
  const input = await readInput(flags);

  const declared = project.file.tools?.find(tool => tool.name === toolName);
  let versionId: string;
  let draft: VersionRow | null = null;
  if (flags.version) {
    if (declared?.data?.access === 'write') {
      await confirmWrites(toolName, flags);
    }
    versionId = await resolveVersion(api, artifactPath, flags.version);
  } else {
    const tools = readTools(project);
    step('bundling the current code');
    const bundle = await bundleProject(project, tools, { minify: true });
    if (declared?.data?.access !== 'read' && writesData(bundle.code)) {
      await confirmWrites(toolName, flags);
    }
    draft = await uploadDraft(project, api, artifactPath, bundle.code);
    versionId = draft.id;
  }

  let result: TestResult;
  try {
    step(`running ${color.bold(toolName)}`);
    result = await api.request<TestResult>(
      `${artifactPath}/custom-code/version/${versionId}/test`,
      { method: 'POST', json: { tool: toolName, input } }
    );
  } finally {
    if (draft) await discardDraft(api, artifactPath, draft, flags.keepDraft);
  }

  if (flags.json) {
    printJson(result);
    if (!result.ran || result.error) process.exitCode = 1;
    return;
  }

  report(result);
};

const report = (result: TestResult): void => {
  for (const line of result.logs ?? []) {
    note(`${color.gray('│')} ${line}`);
  }

  // Checked before anything was deployed, so this is the one failure that costs
  // nothing — and it is the same refusal an MCP client would have made.
  if (!result.ran) {
    fail("the input does not match the tool's own input schema");
    for (const violation of result.inputViolations ?? []) {
      note(`  ${describeViolation(violation)}`);
    }
    process.exitCode = 1;
    return;
  }

  const took = result.durationMs
    ? color.gray(` in ${formatDuration(result.durationMs)}`)
    : '';

  if (result.error) {
    fail(`the tool returned an error${took}`);
    note(`  ${result.error}`);
    process.exitCode = 1;
    return;
  }

  success(`ran${took}`);
  say(
    typeof result.output === 'string'
      ? result.output
      : JSON.stringify(result.output, null, 2)
  );

  // A declared output schema is a promise to the MCP client, and one the boot
  // loop enforces: a tool that declares one and returns something else becomes
  // an error for the whole call. Better to read it here.
  if (result.outputViolations?.length) {
    fail('the output does not match the declared output schema');
    for (const violation of result.outputViolations) {
      note(`  ${describeViolation(violation)}`);
    }
    process.exitCode = 1;
  }
};

// Property names survive minifying, so the calls show in the bundle. It's
// the whole project's bundle, so a function next to a writer is flagged too.
export const writesData = (code: string): boolean =>
  /\bdata\.(insert|update|delete|write)\(/.test(code);

/**
 * A test runs against the real database, so a function that writes leaves
 * its rows behind. Asked first in a terminal; without one (CI, agents) it
 * needs --yes, before any draft is made.
 */
const confirmWrites = async (
  toolName: string,
  flags: { yes?: boolean; json?: boolean }
): Promise<void> => {
  warn(
    `${toolName} can write to the project's database, and a test writes for real: what it inserts, updates or deletes stays.`
  );
  if (flags.yes) return;
  if (!process.stdin.isTTY) {
    throw new CliError(`Not run: ${toolName} writes to the database`, {
      hint: 'Pass --yes to run it without a terminal, or give it `"data": { "access": "read" }` in ganju.json if it only reads.'
    });
  }
  if (!(await confirm('Run it anyway?'))) {
    throw new CliError('Not run', {
      hint: 'Give the function `"data": { "access": "read" }` in ganju.json if it only reads, or pass --yes.'
    });
  }
};

const readInput = async (flags: {
  input?: string;
  inputFile?: string;
}): Promise<Record<string, unknown>> => {
  if (flags.input && flags.inputFile) {
    throw new CliError('Pass --input or --input-file, not both');
  }
  const raw = flags.inputFile
    ? await readFile(flags.inputFile, 'utf8').catch(() => {
        throw new CliError(`Could not read ${flags.inputFile}`);
      })
    : flags.input;

  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new CliError(
      `The input is not valid JSON — ${error instanceof Error ? error.message : String(error)}`,
      { hint: 'Quote it for your shell: --input \'{"orderId":"A-1"}\'' }
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new CliError('The input must be a JSON object');
  }
  return parsed as Record<string, unknown>;
};

const resolveVersion = async (
  api: ApiClient,
  artifactPath: string,
  requested: string
): Promise<string> => {
  const list = await api.request<VersionList>(
    `${artifactPath}/custom-code/versions`
  );

  if (requested === 'active') {
    if (!list.activeVersionId) {
      throw new CliError('This artifact has no live version yet', {
        hint: `Run \`ganju deploy${onProject()}\` first, or test the current code with no --version.`
      });
    }
    return list.activeVersionId;
  }
  if (requested === 'latest') {
    const newest = list.versions[0];
    if (!newest) throw new CliError('This artifact has no versions yet');
    return newest.id;
  }

  const number = Number.parseInt(requested, 10);
  const match = list.versions.find(row =>
    Number.isInteger(number) ? row.version === number : row.id === requested
  );
  if (!match) {
    throw new CliError(`No version "${requested}"`, {
      hint: 'Run `ganju versions` to see what exists. `latest` and `active` also work.'
    });
  }
  return match.id;
};

/**
 * Upload the current code as a draft so it can be tested.
 *
 * A version is the unit of both code and contract, and there is nothing for
 * the test endpoint to name that is not one. `discardDraft` removes it after.
 */
const uploadDraft = async (
  project: LoadedProject,
  api: ApiClient,
  artifactPath: string,
  code: string
): Promise<VersionRow> => {
  const tools = readTools(project);
  const config = buildConfig(project.file);
  const version = await api.request<VersionRow>(
    `${artifactPath}/custom-code/version`,
    {
      method: 'POST',
      json: { manifest: buildManifest(tools), ...(config ? { config } : {}) }
    }
  );

  await api.request(
    `${artifactPath}/custom-code/version/${version.id}/bundle`,
    {
      method: 'PUT',
      headers: {
        'content-type': 'application/javascript',
        'content-length': String(Buffer.byteLength(code, 'utf8'))
      },
      body: code
    }
  );

  return version;
};

/**
 * Remove the draft a test uploaded, so tests don't pile up as versions or use
 * up their numbers. An API from before this existed keeps it, as it always
 * did, and a failure here never fails the test.
 */
export const discardDraft = async (
  api: ApiClient,
  artifactPath: string,
  draft: VersionRow,
  keep?: boolean
): Promise<void> => {
  const kept = (): void => {
    note(color.gray(`  saved as draft v${draft.version} — not published`));
  };
  if (keep) return kept();
  try {
    await api.request(`${artifactPath}/custom-code/version/${draft.id}`, {
      method: 'DELETE'
    });
  } catch {
    kept();
  }
};
