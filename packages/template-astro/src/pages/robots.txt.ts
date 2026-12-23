import type { APIRoute } from 'astro';
import { getSiteBasePath } from '../utils/routing/routeLocale';

export const GET: APIRoute = ({ site }) => {
  const basePath = getSiteBasePath().replace(/\/+$/, '');
  const origin = site ? site.origin.replace(/\/$/, '') + basePath : '';
  const lines = [
    'User-agent: *',
    'Allow: /',
  ];
  if (origin) {
    lines.push('', 'Sitemap: ' + origin + '/sitemap.xml');
  }

  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain' },
  });
};
