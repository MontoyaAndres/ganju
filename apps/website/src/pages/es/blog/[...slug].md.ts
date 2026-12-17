import type { APIRoute } from 'astro';
import { blogPosts, type BlogPost } from '../../../lib/blog';
import { postMarkdown } from '../../../lib/llms';

export async function getStaticPaths() {
  const posts = await blogPosts('es');
  return posts.map(entry => ({ params: { slug: entry.id }, props: { entry } }));
}

export const GET: APIRoute = ({ props }) =>
  new Response(postMarkdown((props as { entry: BlogPost }).entry), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' }
  });
