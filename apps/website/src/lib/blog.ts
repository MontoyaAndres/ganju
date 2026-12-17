import { getCollection } from 'astro:content';
import type { Lang } from './i18n';
import { SITE } from './site';

export const BLOG = {
  en: {
    root: '/blog/',
    feed: '/rss.xml',
    md: '/blog.md',
    name: `${SITE.name} Blog`,
    title: 'Blog',
    description: 'Updates, guides, and stories from the Ganju team.',
    heading: 'Latest from Ganju',
    intro: 'Product updates, guides, and notes on connecting AI to real work.',
    back: '← Blog',
    home: 'Home',
    dateLocale: 'en-US',
    feedLanguage: 'en-us'
  },
  es: {
    root: '/es/blog/',
    feed: '/es/rss.xml',
    md: '/es/blog.md',
    name: `Blog de ${SITE.name}`,
    title: 'Blog',
    description: 'Novedades, guías e historias del equipo de Ganju.',
    heading: 'Lo último de Ganju',
    intro:
      'Novedades del producto, guías y notas para conectar la IA con el trabajo real.',
    back: '← Blog',
    home: 'Inicio',
    dateLocale: 'es-CO',
    feedLanguage: 'es-co'
  }
} as const satisfies Record<Lang, unknown>;

const collectionOf = (lang: Lang) => (lang === 'es' ? 'blogEs' : 'blog');

export async function blogPosts(lang: Lang) {
  return (await getCollection(collectionOf(lang)))
    .filter(p => !p.data.draft)
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export type BlogPost = Awaited<ReturnType<typeof blogPosts>>[number];

export const postPath = (lang: Lang, id: string) => `${BLOG[lang].root}${id}/`;

/** hreflang set for a post: only the languages it was actually written in. */
export async function postAlternates(
  id: string
): Promise<Record<string, string> | undefined> {
  const [en, es] = await Promise.all([blogPosts('en'), blogPosts('es')]);
  const hasEn = en.some(p => p.id === id);
  const hasEs = es.some(p => p.id === id);
  if (!hasEn || !hasEs) return undefined;
  return { en: postPath('en', id), es: postPath('es', id) };
}

export const formatPostDate = (lang: Lang, d: Date) =>
  d.toLocaleDateString(BLOG[lang].dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC'
  });

/** Escape the five characters that are not legal as raw text in XML. */
const xml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export async function blogFeed(lang: Lang): Promise<string> {
  const t = BLOG[lang];
  const items = (await blogPosts(lang))
    .map(post => {
      const url = new URL(postPath(lang, post.id), SITE.url).href;
      return `    <item>
      <title>${xml(post.data.title)}</title>
      <link>${xml(url)}</link>
      <guid isPermaLink="true">${xml(url)}</guid>
      <description>${xml(post.data.description)}</description>
      <pubDate>${post.data.date.toUTCString()}</pubDate>
      <author>${xml(SITE.email)} (${xml(post.data.author)})</author>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(t.name)}</title>
    <link>${xml(`${SITE.url}${t.root}`)}</link>
    <description>${xml(t.description)}</description>
    <language>${t.feedLanguage}</language>
    <atom:link href="${xml(`${SITE.url}${t.feed}`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

export async function blogIndexMarkdown(lang: Lang): Promise<string> {
  const t = BLOG[lang];
  const lines = (await blogPosts(lang)).map(p => {
    const date = p.data.date.toISOString().slice(0, 10);
    return `- [${p.data.title}](${SITE.url}${BLOG[lang].root}${p.id}.md) — ${date} — ${p.data.description}`;
  });
  return `# ${t.name}\n\n${t.description}\n\n${lines.join('\n')}\n`;
}
