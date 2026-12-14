export const arrow = '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14" stroke="currentColor" stroke-width="1.5"/></svg>';

export function escape(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function pad(number) {
  return String(number).padStart(2, '0');
}

export function external(url, label, className = '') {
  return `<a class="text-link ${className}" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}${arrow}<span class="sr-only"> (opens in a new tab)</span></a>`;
}

export function pageUrl(site, path) {
  if (!site.url) return '';
  return path ? new URL(path, site.url).href : site.url;
}

function head({ site, title, description, path, type, assets, script }) {
  const url = pageUrl(site, path);
  const canonical = url ? `<link rel="canonical" href="${escape(url)}"><meta property="og:url" content="${escape(url)}">` : '';
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f6f5ef">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:type" content="${type}">
  ${canonical}
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${escape(assets.css)}">
  ${script ? `<script src="${escape(assets.js)}" defer></script>` : ''}
</head>`;
}

// On the home page the sections are anchors; every other page links back to them.
function header(site, { home, workCount, blog, current }) {
  const base = home ? '' : '/';
  const blogLink = blog ? `<a href="/blog/"${current === 'blog' ? ' aria-current="page"' : ''}>Blog</a>` : '';
  const wordmark = home
    ? `<a class="wordmark" href="#top" aria-label="${escape(site.name)} — back to top">`
    : `<a class="wordmark" href="/" aria-label="${escape(site.name)} — home">`;
  return `<header class="site-header wrap">
    ${wordmark}${escape(site.name)}<span class="wordmark-dot" aria-hidden="true">.</span></a>
    <nav aria-label="Primary navigation"><a href="${base}#work">Work<span class="nav-count">${pad(workCount)}</span></a><a href="${base}#about">About</a>${blogLink}<a href="${base}#contact">Contact ${arrow}</a></nav>
  </header>`;
}

function footer(site) {
  return `<footer class="site-footer wrap"><span>© ${new Date().getUTCFullYear()} ${escape(site.name)}</span><span class="footer-note">Made with curiosity.</span><a href="#top">Back to top <span aria-hidden="true">↑</span></a></footer>`;
}

export function page({ site, title, description, path, type = 'website', assets, script = false, nav, main }) {
  return `<!doctype html>
<html lang="en" data-motion="paused">
${head({ site, title, description, path, type, assets, script })}
<body id="top">
  <a class="skip-link" href="#main">Skip to content</a>
  ${header(site, nav)}
  <main id="main" class="wrap" tabindex="-1">
    ${main}
  </main>
  ${footer(site)}
</body>
</html>`;
}
