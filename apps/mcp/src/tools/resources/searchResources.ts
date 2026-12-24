import { db, type ResourceSearchTimings } from '@ganju/db';
import { utils } from '@ganju/utils';

import { untrustedResult } from '../../utils';
import { ToolDefinition } from '../types';

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

const RESULT_GUIDANCE =
  'Returns up to `limit` excerpts (default 5, max 20) with uri/title/score/excerpt, most relevant first (score is semantic similarity; an exact-match hit can outrank a higher score), plus, when known, `source` (a link to the original: the web page, or the file in Drive/OneDrive), `page`, `section` (heading path, sheet or slide) and `updatedAt`. Cite what you use: "title, p. N" when there is a page — N is always the `page` field, the page number a PDF viewer shows, never a page number printed in the excerpt text, since the two differ in most books — the section when there is one, and the `source` URL when there is one; mention `updatedAt` when the answer depends on how current the information is.';

export const searchResources: ToolDefinition = {
  title: 'Search Resources',
  description: `REQUIRED FIRST CALL on every user message before composing your answer. Pass the user's question (or a slightly rephrased natural-language version) as \`query\` — this searches every resource attached to this MCP server by meaning AND by exact words, so it finds paraphrases as well as literal ids, codes, SKUs and names, and returns the most relevant chunks first. Keep exact identifiers from the user's message verbatim in the query. ALWAYS call this before answering anything about the user's data, project, or any domain-specific topic; skipping it means answering blind and risking hallucination. ${RESULT_GUIDANCE} Call read-resource for full content / send-resource to deliver the file. Only skip on pure chit-chat with no factual content (greetings, thanks).`,
  clientDescription: `Search the files, notes and web pages attached to this MCP server, by meaning and by exact words, so it finds paraphrases as well as literal ids, codes, SKUs and names. Use when the answer may be in the user's own documents, or depends on their business or project. Pass the question in natural language as \`query\`, keeping exact identifiers verbatim. ${RESULT_GUIDANCE} read-resource returns a document's full text.`,
  schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description:
          'Natural language description of what to find (e.g. "shipping policy", "Q3 revenue numbers").'
      },
      limit: {
        type: 'number',
        description: `Maximum number of chunks to return (1-${MAX_LIMIT}). Defaults to ${DEFAULT_LIMIT}.`
      }
    },
    required: ['query']
  },
  handler: async (args, context) => {
    const query = String(args.query || '').trim();
    if (!query) {
      return {
        content: [{ type: 'text', text: 'Query is required.' }]
      };
    }

    const requestedLimit = Number(args.limit) || DEFAULT_LIMIT;
    const limit = Math.max(1, Math.min(MAX_LIMIT, requestedLimit));

    const startedAt = Date.now();
    const queryEmbedding = await context.embedQuery(query);
    const embedMs = Date.now() - startedAt;
    if (!queryEmbedding) {
      return {
        content: [
          {
            type: 'text',
            text: 'Embedding service is not configured (set EMBEDDING_API_KEY).'
          }
        ]
      };
    }

    const timings: ResourceSearchTimings = {};
    const rows = await db.searchResourceChunks(context.db, {
      artifactId: context.artifactId,
      query,
      embedding: queryEmbedding,
      limit,
      rerank: utils.createResourceReranker(
        { env: context.env },
        context.rerank
      ),
      timings
    });

    // One line per search, to see where its time goes: the embedding call, the
    // fused query and the reranker. The rest of a tools/call — assembling the
    // server, the transport — is the gap between totalMs and the request's own
    // wall time in the invocation log. No query text: that is user content.
    console.log(
      JSON.stringify({
        event: 'search-resources.timing',
        artifactId: context.artifactId,
        totalMs: Date.now() - startedAt,
        embedMs,
        ...timings,
        limit,
        results: rows.length
      })
    );

    if (rows.length === 0) {
      return {
        content: [
          {
            type: 'text',
            text: 'No matching resource chunks found. Resources may not be indexed yet.'
          }
        ]
      };
    }

    const results = rows.map(db.toResourceSearchResult);

    // Labelled like any outside text; flagged only when an excerpt reads like
    // instructions, since this runs before nearly every answer.
    return untrustedResult('search-resources', JSON.stringify(results), {
      flag: results.some(
        r => utils.findInstructionLikeText(r.excerpt).length > 0
      )
    });
  }
};
