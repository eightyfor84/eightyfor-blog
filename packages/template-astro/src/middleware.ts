import { defineMiddleware } from 'astro:middleware';
import { getCurrentLocale, getCurrentRouteLocale, getRouteLocaleFromPath, languageMode, toContentLocale, toRouteLocale } from './utils/routing/routeLocale';

function mergeVaryHeader(current: string | null, value: string): string {
  const parts = new Set(
    String(current || '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
  );
  parts.add(value);
  return Array.from(parts).join(', ');
}

export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = context.url.pathname;
  const isCssAsset = pathname.endsWith('.css') || (pathname.startsWith('/_astro/') && pathname.includes('.css'));
  const hasExtension = /\.[a-zA-Z0-9]+$/.test(pathname);
  const isHtmlPage = !isCssAsset && !hasExtension;

  // Language routing is selected by the source route layer. In multi mode,
  // gen builds one locale at a time with an Astro base ending in the locale
  // segment; the route helper derives the active locale from that base.
  const devLocale = (globalThis as any).__chronicleDevLocaleALS?.getStore?.();
  const routeLocale = languageMode === 'multi'
    ? (devLocale ? toRouteLocale(devLocale) : (getRouteLocaleFromPath(pathname) ?? getCurrentRouteLocale()))
    : undefined;
  const detectedLocale = routeLocale ? toContentLocale(routeLocale) : getCurrentLocale();

  // 禁用中间件的自动重定向；无语言路径重定向由构建器的 dist 组装负责。
  // if (!routeLocale && isHtmlPage) {
  //   const localizedPath = buildLocalizedPath(detectedLocale, pathname);
  //   const targetUrl = new URL(localizedPath, context.url);
  //   targetUrl.search = context.url.search;
  //   return Response.redirect(targetUrl, 302);
  // }

  // 设置当前 locale 到 context，让所有页面都可以访问。
  context.locals.locale = detectedLocale;
  context.locals.routeLocale = routeLocale;

  // 继续处理请求
  const response = await next();

  // 可选：在响应头中设置 Content-Language 和 Vary 以免缓存导致语言切换失效
  response.headers.set('Content-Language', detectedLocale);
  response.headers.set('Vary', mergeVaryHeader(response.headers.get('Vary'), 'Cookie'));
  response.headers.set('Vary', mergeVaryHeader(response.headers.get('Vary'), 'Accept-Language'));

  // Force page revalidation to avoid stale SSR HTML in old browsers.
  if (isHtmlPage) {
    response.headers.set('Cache-Control', 'no-store, no-cache, max-age=0, must-revalidate, proxy-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
  }

  // Keep global/home style assets quickly revalidating without long-lived browser cache.
  if (isCssAsset) {
    response.headers.set('Cache-Control', 'no-cache, max-age=0, must-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
  }

  return response;
});
