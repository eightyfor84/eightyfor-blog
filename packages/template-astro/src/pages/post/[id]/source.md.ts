import type { APIRoute } from 'astro';
import { dataSource } from '../../../data';
import { getLocale } from '../../../utils/site/i18n';
import { toRouteLocale } from '../../../utils/routing/routeLocale';

export const prerender = true;

/**
 * Raw Markdown of a post, served as its own cacheable file.
 *
 * The reader-facing "Copy Markdown" / "View source" actions fetch this on
 * demand instead of carrying the source inside every post's HTML — the payload
 * grows with the article, so inlining it doubled long posts for a button most
 * readers never press.
 */
export async function getStaticPaths() {
  const posts = dataSource.getPublishedPosts();
  return posts.map((post: any) => ({ params: { id: String(post.id) }, props: { id: String(post.id) } }));
}

export const GET: APIRoute = ({ params, locals }) => {
  const routeLang = toRouteLocale(getLocale(locals));
  const post = dataSource.getPostById(String(params.id || ''), routeLang);
  if (!post) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const body = String(post.content || '');
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      Vary: 'Accept-Encoding',
    },
  });
};
