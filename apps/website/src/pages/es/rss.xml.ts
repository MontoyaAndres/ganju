import type { APIRoute } from 'astro';
import { blogFeed } from '../../lib/blog';

export const GET: APIRoute = async () =>
  new Response(await blogFeed('es'), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' }
  });
