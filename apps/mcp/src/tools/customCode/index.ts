import { CustomCodeToolConfig, utils } from '@ganju/utils';
import type { DispatchNamespace } from '@cloudflare/workers-types';

import { ToolDefinition } from '../types';
import type { ChatPerson, ConversationOrigin } from '@ganju/utils';

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
};

const text = (value: string): ToolResult => ({
  content: [{ type: 'text', text: value }]
});

/**
 * Validate one `artifact_tool.config` of definition `custom-code`. Returns null
 * (so the boot loop skips the row) when the shape is malformed. All validation
 * lives in the shared zod schema; this adapts safeParse to a nullable result.
 */
export const parseCustomCodeConfig = (
  raw: unknown
): CustomCodeToolConfig | null => {
  const result = utils.Schema.CUSTOM_CODE_CONFIG.safeParse(raw);
  return result.success ? result.data : null;
};

/**
 * One tool entry from a published version's manifest — the contract half of the
 * version, read from Postgres at boot so `tools/list` never touches the
 * dispatcher.
 */
export interface CustomCodeToolEntry {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
  expose?: boolean;
}

/**
 * Read a version's `tools` column into a usable list, dropping any entry that
 * doesn't satisfy the manifest schema.
 *
 * Skip-and-log rather than throw, matching how proxied tools are handled: the
 * column was validated on the way in, so a bad entry means a hand-edited row or
 * a schema change we didn't migrate — neither of which should take out
 * `tools/list` for the whole artifact.
 */
export const parseCustomCodeTools = (raw: unknown): CustomCodeToolEntry[] => {
  if (!Array.isArray(raw)) return [];
  const parsed: CustomCodeToolEntry[] = [];
  for (const entry of raw) {
    const result = utils.Schema.CUSTOM_CODE_TOOL.safeParse(entry);
    if (!result.success) {
      console.error(
        'Skipping a custom-code tool entry that no longer parses',
        result.error.issues[0]?.message
      );
      continue;
    }
    parsed.push(result.data as CustomCodeToolEntry);
  }
  return parsed;
};

// A call token outlives its run by this much, so a call the script starts
// just before its deadline still reaches the broker.
const CALL_TOKEN_MARGIN_MS = 60_000;

/**
 * Run one tool from an artifact's deployed script.
 *
 * The dispatch is by script NAME — `artifact_<id>` — which is why a rename of
 * the user's slug can't break it and why one script serves every tool the
 * artifact declares. The outbound parameters travel with the `.get()` so the
 * outbound worker can screen whatever the script fetches; they are read from the
 * stored config, never from anything the script says.
 *
 * Failures come back as `Error: …` text rather than thrown, per the tool
 * convention — the model gets something actionable instead of a protocol error.
 *
 * `dispatched` reports whether the call reached the isolate, which is what the
 * caller meters on. A tool that threw, timed out or ran long still spent the
 * compute and still counts; a deployment with no dispatch namespace, or a name
 * with no script behind it, never started one and must not.
 */
export const executeCustomCodeCall = async (
  dispatcher: DispatchNamespace | undefined,
  config: CustomCodeToolConfig,
  input: {
    artifactId: string;
    // The dispatch-namespace name of the active version's bundle, read from the
    // version row by the boot loop. Passed rather than derived: a name is minted
    // per upload now, so there is no convention left to reconstruct it from.
    scriptName: string;
    // The active version, which the call token names for the broker.
    versionId: string;
    toolName: string;
    args: Record<string, unknown>;
    // The customer a channel bot is serving, from the trusted channel headers.
    participantId?: string;
    // How that customer reached the business.
    origin?: ConversationOrigin | null;
    // A member of the business's team, in their private chat with the bot.
    teamMemberId?: string;
    // The customer or team member as the chat knows them.
    person?: ChatPerson | null;
  },
  // Signs the call token. Without it the function runs, but ctx.data refuses.
  tokenSecret?: string
): Promise<{ result: ToolResult; logs: string[]; dispatched: boolean }> => {
  if (!dispatcher) {
    return {
      result: text(
        'Error: custom tools are not available on this deployment (no dispatch namespace is bound).'
      ),
      logs: [],
      dispatched: false
    };
  }

  const { scriptName } = input;

  let script;
  try {
    script = dispatcher.get(
      scriptName,
      {},
      {
        outbound: {
          [utils.constants.CUSTOM_CODE_OUTBOUND_PARAM_ARTIFACT_ID]:
            input.artifactId,
          [utils.constants.CUSTOM_CODE_OUTBOUND_PARAM_ALLOWED_HOSTS]:
            JSON.stringify(config.allowedHosts || [])
        }
      }
    );
  } catch {
    // `.get()` throws when no script exists under that name — the state after a
    // version was published and the script later removed out of band.
    return {
      result: text(
        `Error: "${input.toolName}" is not deployed. Publish the tool's code again from the Tools page.`
      ),
      logs: [],
      dispatched: false
    };
  }

  let response;
  try {
    // Raced, not aborted. An AbortSignal cannot cross a dispatch-namespace
    // binding that is being proxied to the account, which is what every local
    // `wrangler dev` does — see withDeadline. The per-script CPU ceiling is what
    // actually stops a runaway isolate; this only bounds the wait.
    response = await utils.withDeadline(
      script.fetch(
        `${utils.constants.CUSTOM_CODE_INVOKE_ORIGIN}${utils.constants.CUSTOM_CODE_INVOKE_PATH}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            tool: input.toolName,
            input: input.args,
            // For ctx.customer. The broker trusts only the signed copy.
            ...(input.participantId
              ? {
                  customer: {
                    participantId: input.participantId,
                    origin: input.origin ?? null,
                    ...input.person
                  }
                }
              : {}),
            ...(input.teamMemberId
              ? {
                  teamMember: {
                    participantId: input.teamMemberId,
                    ...input.person
                  }
                }
              : {}),
            ...(tokenSecret
              ? {
                  call: await utils.mintCustomCodeCallToken(
                    {
                      artifactId: input.artifactId,
                      versionId: input.versionId,
                      tool: input.toolName,
                      ttlMs: config.timeoutMs + CALL_TOKEN_MARGIN_MS,
                      ...(input.participantId
                        ? { participantId: input.participantId }
                        : {})
                    },
                    tokenSecret
                  )
                }
              : {})
          })
        }
      ),
      config.timeoutMs
    );
  } catch (error) {
    if (utils.isDeadlineError(error)) {
      return {
        result: text(
          `Error: "${input.toolName}" timed out after ${config.timeoutMs}ms.`
        ),
        logs: [],
        dispatched: true
      };
    }
    return {
      result: text(
        `Error: "${input.toolName}" could not be run — ${
          error instanceof Error ? error.message : String(error)
        }`
      ),
      logs: [],
      dispatched: true
    };
  }

  // Read whole: the cap is for the text the model gets, and cutting the
  // envelope would turn a large output into "not valid JSON".
  const raw = await response.text();

  if (!response.ok) {
    // A non-2xx here is the platform refusing to run the script (exceeded CPU,
    // threw during startup), not a handled failure — the SDK reports those as a
    // 200 with an `error` field.
    return {
      result: text(
        `Error: "${input.toolName}" failed — HTTP ${response.status}`
      ),
      logs: [],
      dispatched: true
    };
  }

  let parsed;
  try {
    parsed = utils.Schema.CUSTOM_CODE_INVOKE_RESPONSE.safeParse(
      JSON.parse(raw)
    );
  } catch {
    return {
      result: text(
        `Error: "${input.toolName}" returned a response that is not valid JSON.`
      ),
      logs: [],
      dispatched: true
    };
  }

  if (!parsed.success) {
    return {
      result: text(
        `Error: "${input.toolName}" returned an unexpected response shape.`
      ),
      logs: [],
      dispatched: true
    };
  }

  const logs = parsed.data.logs.map(entry =>
    entry.level === 'log' ? entry.message : `[${entry.level}] ${entry.message}`
  );

  // What the script threw can quote what it fetched (an API's error body, a
  // record it was reading), so it is labelled like the script's answers are:
  // always wrapped, flagged when it reads like instructions.
  if (parsed.data.error) {
    return {
      result: utils.untrustedErrorResult(
        'Error:',
        input.toolName,
        parsed.data.error,
        { flag: utils.readsLikeInstructions(parsed.data.error) }
      ),
      logs,
      dispatched: true
    };
  }

  const output = parsed.data.output;

  // structuredContent is only meaningful for an object — MCP defines it as a
  // JSON object matching outputSchema. A scalar or array return still reaches
  // the model, as text.
  const structured =
    output && typeof output === 'object' && !Array.isArray(output)
      ? (output as Record<string, unknown>)
      : undefined;

  return {
    result: {
      content: [
        {
          type: 'text',
          text: utils.capText(
            typeof output === 'string'
              ? output
              : JSON.stringify(output ?? null, null, 2),
            utils.constants.CUSTOM_CODE_MAX_RESPONSE_BYTES,
            utils.findNextCursor(output)
          )
        }
      ],
      ...(structured ? { structuredContent: structured } : {})
    },
    logs,
    dispatched: true
  };
};

// `custom-code` is never dispatched through the registry: the MCP controller
// registers one derived tool per entry in the active version's manifest at boot
// and handles the call there. This entry exists so toolRegistry.get('custom-code')
// resolves (the boot loop expects every definition key to be present), but a
// direct call is a misconfiguration.
export const customCode: ToolDefinition = {
  title: 'Custom Code',
  description:
    'Internal: parent definition for user-authored tools running on Workers for Platforms. Each tool the published version declares registers as its own named tool.',
  schema: { type: 'object', properties: {} },
  handler: async () =>
    text(
      'Error: custom-code is a parent definition and is not directly callable.'
    )
};
