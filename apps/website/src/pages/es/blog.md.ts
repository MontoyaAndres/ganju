import type { APIRoute } from 'astro';
import { blogIndexMarkdown } from '../../lib/blog';

export const GET: APIRoute = async () =>
  new Response(await blogIndexMarkdown('es'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' }
  });
