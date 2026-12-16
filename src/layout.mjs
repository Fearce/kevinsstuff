export const arrow = '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14" stroke="currentColor" stroke-width="1.5"/></svg>';

const sun = '<svg class="icon theme-icon theme-icon--sun" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const moon = '<svg class="icon theme-icon theme-icon--moon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';

export const themeColors = { dark: '#121614', light: '#f6f5ef' };

// Inline and render-blocking so a stored light choice applies before first paint; delegated so pages without main.js get the toggle too.
const themeScript = `(()=>{const r=document.documentElement,c=${JSON.stringify(themeColors)};let s;try{s=localStorage.getItem('theme')}catch{}const apply=t=>{r.dataset.theme=t;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',c[t]);const b=document.querySelector('[data-theme-toggle]');if(b){const next=t==='dark'?'light':'dark';b.setAttribute('aria-label','Switch to '+next+' theme');b.title='Switch to '+next+' theme'}};apply(s==='light'?'light':'dark');document.addEventListener('DOMContentLoaded',()=>apply(r.dataset.theme));document.addEventListener('click',e=>{if(!e.target.closest('[data-theme-toggle]'))return;const t=r.dataset.theme==='dark'?'light':'dark';apply(t);try{localStorage.setItem('theme',t)}catch{}})})()`;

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
  <meta name="theme-color" content="${themeColors.dark}">
  <meta name="color-scheme" content="dark light">
  <script>${themeScript}</script>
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
    <nav aria-label="Primary navigation"><a href="${base}#work">Work<span class="nav-count">${pad(workCount)}</span></a><a href="${base}#about">About</a>${blogLink}<a href="${base}#contact">Contact ${arrow}</a><button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch to light theme" title="Switch to light theme">${sun}${moon}</button></nav>
  </header>`;
}

function footer(site) {
  return `<footer class="site-footer wrap"><span>© ${new Date().getUTCFullYear()} ${escape(site.name)}</span><span class="footer-note">Made with curiosity.</span><a href="#top">Back to top <span aria-hidden="true">↑</span></a></footer>`;
}

export function page({ site, title, description, path, type = 'website', assets, script = false, nav, main }) {
  return `<!doctype html>
<html lang="en" data-theme="dark" data-motion="paused">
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
