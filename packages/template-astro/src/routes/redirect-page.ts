/**
 * Source-level redirect page template used by gen when it writes no-language
 * aliases into the final dist root. The generated HTML is a build artifact;
 * this template is the only source of its markup and locale preference logic.
 */
export interface RedirectPageInput {
  path: string;
  targets: Record<string, string>;
  defaultLocale: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderRedirectPage({ path, targets, defaultLocale }: RedirectPageInput): string {
  const entries = Object.entries(targets);
  const defaultHref = targets[defaultLocale] || entries[0]?.[1] || '/';
  const safeTargets = JSON.stringify(targets).replace(/</g, '\\u003c');
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Redirecting…</title>
    <meta http-equiv="refresh" content="0; url=${escapeHtml(defaultHref)}" />
    <link rel="canonical" href="${escapeHtml(defaultHref)}" />
  </head>
  <body>
    <p>Redirecting to <a href="${escapeHtml(defaultHref)}">${escapeHtml(path)}</a>…</p>
    <script>
      (function () {
        var targets = ${safeTargets};
        var preferred = '';
        try { preferred = localStorage.getItem('locale') || ''; } catch (e) {}
        if (preferred === 'follow' || !preferred) {
          preferred = (navigator.language || '').toLowerCase().indexOf('zh') === 0 ? 'zh-CN' : 'en';
        }
        var target = targets[preferred] || targets[${JSON.stringify(defaultLocale)}] || ${JSON.stringify(defaultHref)};
        if (target) window.location.replace(target + window.location.search + window.location.hash);
      })();
    </script>
  </body>
</html>
`;
}
