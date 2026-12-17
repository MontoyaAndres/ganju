import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { UNRELEASED_DOCS } from './lib/unreleased-docs';

const DOCS_PATTERN = ['**/*.md', ...UNRELEASED_DOCS.map(slug => `!${slug}.md`)];

const docs = defineCollection({
  loader: glob({ base: './src/content/docs', pattern: DOCS_PATTERN }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number().default(100),
    updated: z.coerce.date().optional(),
    /** Get started steps: rough minutes the step takes. */
    minutes: z.number().optional(),
    /** Get started steps: what the reader has once the step is done. */
    outcome: z.string().optional()
  })
});

/**
 * The Spanish docs are a parallel tree, not a `lang` field on the English one:
 * the collection is what `getCollection` iterates to build routes, and keeping
 * them separate means neither language can accidentally leak into the other's
 * sidebar, `llms.txt`, or `/docs.md` index. File ids match one-to-one across
 * the two trees — `tools/gmail` here is `tools/gmail` there — which is what
 * makes the hreflang pairing mechanical.
 */
const docsEs = defineCollection({
  loader: glob({ base: './src/content/docs-es', pattern: DOCS_PATTERN }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number().default(100),
    updated: z.coerce.date().optional(),
    /** Get started steps: rough minutes the step takes. */
    minutes: z.number().optional(),
    /** Get started steps: what the reader has once the step is done. */
    outcome: z.string().optional()
  })
});

const postSchema = z.object({
  title: z.string(),
  description: z.string(),
  date: z.coerce.date(),
  updated: z.coerce.date().optional(),
  author: z.string().default('Ganju'),
  draft: z.boolean().default(false)
});

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.md' }),
  schema: postSchema
});

// File ids match the English posts one-to-one, which pairs them for hreflang.
const blogEs = defineCollection({
  loader: glob({ base: './src/content/blog-es', pattern: '**/*.md' }),
  schema: postSchema
});

export const collections = { docs, docsEs, blog, blogEs };
