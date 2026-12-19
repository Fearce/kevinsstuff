import { arrow, escape, page, pad } from './layout.mjs';

const back = '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6" stroke="currentColor" stroke-width="1.5"/></svg>';
const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WORDS_PER_MINUTE = 220;

export function blogPath(post) {
  return post ? `/blog/${post.slug}/` : '/blog/';
}

export function linkTargets(text) {
  return [...String(text).matchAll(INLINE)].filter(match => match[4] !== undefined).map(match => match[4]);
}

export function isSafeHref(href) {
  if (href.startsWith('/')) return !href.startsWith('//');
  try {
    const url = new URL(href);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function anchor(href, label) {
  if (!isSafeHref(href)) throw new Error(`Unsafe link in post text: ${href}`);
  return href.startsWith('/')
    ? `<a href="${escape(href)}">${escape(label)}</a>`
    : `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)}<span class="sr-only"> (opens in a new tab)</span></a>`;
}

// Post text allows **bold**, `code` and [links](url); everything else is escaped.
export function inline(text) {
  let html = '';
  let last = 0;
  for (const match of String(text).matchAll(INLINE)) {
    html += escape(text.slice(last, match.index));
    if (match[1] !== undefined) html += `<strong>${escape(match[1])}</strong>`;
    else if (match[2] !== undefined) html += `<code>${escape(match[2])}</code>`;
    else html += anchor(match[4], match[3]);
    last = match.index + match[0].length;
  }
  return html + escape(text.slice(last));
}

export function formatDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function blockText(block) {
  switch (block.type) {
    case 'list': return block.items.join(' ');
    case 'table': return [...block.head, ...block.rows.flat()].join(' ');
    case 'stats': return block.items.map(item => `${item.value} ${item.label} ${item.detail || ''}`).join(' ');
    case 'chart': return `${block.title} ${block.caption || ''}`;
    case 'code': return `${block.caption || ''} ${block.text}`;
    default: return block.text;
  }
}

export function readingMinutes(post) {
  const words = [post.summary, ...post.body.map(blockText)].join(' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

function signed(value, unit, decimals = 1) {
  const rounded = Math.round(value * 10 ** decimals) / 10 ** decimals;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toFixed(decimals)}${unit}`;
}

function niceStep(span) {
  const raw = span / 7;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map(factor => factor * magnitude).find(step => step >= raw);
}

function stackedSegments(row, series) {
  let positive = 0;
  let negative = 0;
  return series.map((entry, index) => {
    const value = row.values[entry.key];
    const from = value >= 0 ? positive : negative + value;
    if (value >= 0) positive += value; else negative += value;
    return { index, entry, value, from, to: from + Math.abs(value) };
  });
}

function chartDomain(block) {
  const points = [0];
  for (const row of block.rows) {
    for (const segment of stackedSegments(row, block.series)) points.push(segment.from, segment.to);
    if (row.total !== undefined) points.push(row.total);
    if (row.range) points.push(...row.range);
  }
  const step = niceStep(Math.max(...points) - Math.min(...points) || 1);
  return { min: Math.floor(Math.min(...points) / step) * step, max: Math.ceil(Math.max(...points) / step) * step, step };
}

function chartTooltip(block, row) {
  const lines = block.series.map((entry, index) => `<li><span class="chart-swatch chart-swatch--${index}" aria-hidden="true"></span>${escape(entry.label)}<b>${signed(row.values[entry.key], block.unit)}</b></li>`);
  if (row.total !== undefined) lines.push(`<li class="chart-tip-total">${escape(block.totalLabel)}<b>${signed(row.total, block.unit)}</b></li>`);
  if (row.range) lines.push(`<li>${escape(block.rangeLabel)}<b>${signed(row.range[0], block.unit)} to ${signed(row.range[1], block.unit)}</b></li>`);
  return `<div class="chart-tip" role="tooltip"><p>${escape(row.label)}</p><ul>${lines.join('')}</ul>${row.note ? `<p class="chart-tip-note">${inline(row.note)}</p>` : ''}</div>`;
}

function chartRow(block, row, domain) {
  const at = value => ((value - domain.min) / (domain.max - domain.min)) * 100;
  const drawn = stackedSegments(row, block.series).filter(segment => segment.value !== 0);
  const positives = drawn.filter(segment => segment.value > 0);
  const negatives = drawn.filter(segment => segment.value < 0);
  const ends = new Set([positives.at(-1), negatives.at(-1)].filter(Boolean));
  const segments = drawn.map(segment => {
    const classes = [`chart-bar chart-bar--${segment.index}`, segment.value < 0 ? 'chart-bar--negative' : '', ends.has(segment) ? 'chart-bar--end' : ''].filter(Boolean).join(' ');
    return `<span class="${classes}" style="left:${at(segment.from).toFixed(2)}%;width:${(at(segment.to) - at(segment.from)).toFixed(2)}%"></span>`;
  }).join('');
  const zero = domain.min < 0 ? `<span class="chart-zero" style="left:${at(0).toFixed(2)}%"></span>` : '';
  const range = row.range ? `<span class="chart-range" style="left:${at(row.range[0]).toFixed(2)}%;width:${(at(row.range[1]) - at(row.range[0])).toFixed(2)}%"></span>` : '';
  const total = row.total !== undefined ? `<span class="chart-total" style="left:${at(row.total).toFixed(2)}%"></span>` : '';
  const headline = row.total !== undefined ? row.total : block.series.reduce((sum, entry) => sum + row.values[entry.key], 0);
  const summary = [...block.series.map(entry => `${entry.label} ${signed(row.values[entry.key], block.unit)}`),
    row.total !== undefined ? `${block.totalLabel} ${signed(row.total, block.unit)}` : '',
    row.range ? `${block.rangeLabel} ${signed(row.range[0], block.unit)} to ${signed(row.range[1], block.unit)}` : ''].filter(Boolean).join(', ');
  return `<li class="chart-row" tabindex="0" aria-label="${escape(`${row.label}: ${summary}`)}">
      <span class="chart-label">${escape(row.label)}</span>
      <span class="chart-track" aria-hidden="true">${zero}${segments}${range}${total}</span>
      <span class="chart-value" aria-hidden="true">${signed(headline, block.unit)}</span>
      ${chartTooltip(block, row)}
    </li>`;
}

function chartAxis(domain, unit) {
  const ticks = [];
  const decimals = Number.isInteger(domain.step) ? 0 : 1;
  for (let value = domain.min; value <= domain.max + domain.step / 2; value += domain.step) {
    const left = ((value - domain.min) / (domain.max - domain.min)) * 100;
    const zero = Math.abs(value) < 1e-9;
    const minor = Math.abs(Math.round(value / domain.step)) % 2 === 1;
    const classes = ['chart-tick', zero ? 'chart-tick--zero' : '', minor ? 'chart-tick--minor' : ''].filter(Boolean).join(' ');
    ticks.push(`<span class="${classes}" style="left:${left.toFixed(2)}%"><span>${zero ? `0${unit}` : signed(value, unit, decimals)}</span></span>`);
  }
  return `<div class="chart-axis" aria-hidden="true"><span></span><span class="chart-ticks">${ticks.join('')}</span><span></span></div>`;
}

function chartLegend(block) {
  const items = block.series.map((entry, index) => `<li><span class="chart-swatch chart-swatch--${index}" aria-hidden="true"></span>${escape(entry.label)}</li>`);
  if (block.rows.some(row => row.total !== undefined)) items.push(`<li><span class="chart-key-total" aria-hidden="true"></span>${escape(block.totalLabel)}</li>`);
  if (block.rows.some(row => row.range)) items.push(`<li><span class="chart-key-range" aria-hidden="true"></span>${escape(block.rangeLabel)}</li>`);
  return `<ul class="chart-legend">${items.join('')}</ul>`;
}

function chartTable(block) {
  const head = ['', ...block.series.map(entry => entry.label)];
  if (block.rows.some(row => row.total !== undefined)) head.push(block.totalLabel);
  if (block.rows.some(row => row.range)) head.push(block.rangeLabel);
  if (block.rows.some(row => row.note)) head.push('Sample');
  const rows = block.rows.map(row => {
    const cells = block.series.map(entry => signed(row.values[entry.key], block.unit));
    if (head.includes(block.totalLabel)) cells.push(row.total !== undefined ? signed(row.total, block.unit) : '—');
    if (head.includes(block.rangeLabel)) cells.push(row.range ? `${signed(row.range[0], block.unit)} to ${signed(row.range[1], block.unit)}` : '—');
    if (head.includes('Sample')) cells.push(row.note ? inline(row.note) : '—');
    return `<tr><th scope="row">${escape(row.label)}</th>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`;
  });
  return `<details class="chart-data"><summary>Show the numbers as a table</summary><div class="table-scroll" tabindex="0" role="region" aria-label="${escape(block.title)} as a table"><table class="post-table post-table--numeric"><thead><tr>${head.map(cell => `<th scope="col">${escape(cell)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div></details>`;
}

function chart(block) {
  const domain = chartDomain(block);
  const intervals = Math.round((domain.max - domain.min) / domain.step);
  return `<figure class="post-chart" style="--chart-intervals: ${intervals}">
    <figcaption><span class="post-chart-title">${escape(block.title)}</span>${block.caption ? `<span class="post-chart-caption">${inline(block.caption)}</span>` : ''}</figcaption>
    ${chartLegend(block)}
    ${chartAxis(domain, block.unit)}
    <ol class="chart-rows">${block.rows.map(row => chartRow(block, row, domain)).join('')}</ol>
    ${chartTable(block)}
  </figure>`;
}

function table(block) {
  const head = `<thead><tr>${block.head.map(cell => `<th scope="col">${inline(cell)}</th>`).join('')}</tr></thead>`;
  const rows = block.rows.map(row => `<tr>${row.map((cell, index) => index === 0 ? `<th scope="row">${inline(cell)}</th>` : `<td>${inline(cell)}</td>`).join('')}</tr>`).join('');
  return `<figure class="post-figure">${block.caption ? `<figcaption>${inline(block.caption)}</figcaption>` : ''}<div class="table-scroll" tabindex="0" role="region" aria-label="${escape(block.caption || 'Table')}"><table class="post-table${block.numeric ? ' post-table--numeric' : ''}">${head}<tbody>${rows}</tbody></table></div></figure>`;
}

function stats(block) {
  return `<dl class="post-stats">${block.items.map(item => `<div><dt>${escape(item.label)}</dt><dd><span class="post-stat-value">${escape(item.value)}</span>${item.detail ? `<span class="post-stat-detail">${inline(item.detail)}</span>` : ''}</dd></div>`).join('')}</dl>`;
}

function codeBlock(block) {
  const lang = block.lang ? `<span class="post-code-lang">${escape(block.lang)}</span>` : '';
  const caption = block.caption || block.lang
    ? `<figcaption>${block.caption ? `<span>${inline(block.caption)}</span>` : ''}${lang}</figcaption>`
    : '';
  return `<figure class="post-figure post-code">${caption}<pre tabindex="0"><code>${escape(block.text)}</code></pre></figure>`;
}

function renderBlock(block) {
  switch (block.type) {
    case 'h2': return `<h2>${inline(block.text)}</h2>`;
    case 'code': return codeBlock(block);
    case 'list': return `<${block.ordered ? 'ol' : 'ul'} class="post-list">${block.items.map(item => `<li>${inline(item)}</li>`).join('')}</${block.ordered ? 'ol' : 'ul'}>`;
    case 'table': return table(block);
    case 'stats': return stats(block);
    case 'chart': return chart(block);
    default: return `<p>${inline(block.text)}</p>`;
  }
}

function tagList(post) {
  return post.tags.length ? `<ul class="tags" aria-label="Topics">${post.tags.map(tag => `<li>${escape(tag)}</li>`).join('')}</ul>` : '';
}

function postCard(post, index) {
  return `<article class="post-card" aria-labelledby="post-${escape(post.slug)}">
      <p class="project-meta"><span class="project-number">${pad(index + 1)}</span><time datetime="${escape(post.date)}">${formatDate(post.date)}</time><span class="project-year">${readingMinutes(post)} min read</span></p>
      <h3 id="post-${escape(post.slug)}"><a href="${blogPath(post)}">${escape(post.title)}</a></h3>
      <p class="post-card-summary">${escape(post.summary)}</p>
      ${tagList(post)}
      <a class="text-link post-card-link" href="${blogPath(post)}" aria-hidden="true" tabindex="-1">Read the post ${arrow}</a>
    </article>`;
}

export function renderBlogIndex({ site, projects, posts }, assets) {
  const blog = site.blog;
  return page({
    site, assets, path: blogPath(), title: `${blog.heading} — ${site.name}`, description: blog.description,
    nav: { home: false, workCount: projects.length, blog: true, current: 'blog' },
    main: `<section class="blog-intro" aria-labelledby="blog-heading"><p class="eyebrow hero-eyebrow"><span class="small-mark" aria-hidden="true"></span>${escape(blog.eyebrow)}</p><h1 id="blog-heading">${escape(blog.heading)}<span class="section-period">.</span></h1><p class="hero-description">${escape(blog.description)}</p></section>
    <section class="blog-list" aria-labelledby="posts-heading"><div class="section-heading"><h2 id="posts-heading">Posts<span class="section-period">.</span></h2><span class="eyebrow">${pad(posts.length)} ${posts.length === 1 ? 'post' : 'posts'} / newest first</span></div>${posts.map(postCard).join('')}</section>`,
  });
}

export function renderPost({ site, projects }, post, assets) {
  return page({
    site, assets, path: blogPath(post), type: 'article', title: `${post.title} — ${site.name}`, description: post.summary,
    nav: { home: false, workCount: projects.length, blog: true, current: 'blog' },
    main: `<article class="post" aria-labelledby="post-title">
      <header class="post-header">
        <a class="text-link post-back" href="/blog/">${back}All posts</a>
        <p class="project-meta"><time datetime="${escape(post.date)}">${formatDate(post.date)}</time><span>${readingMinutes(post)} min read</span></p>
        <h1 id="post-title">${escape(post.title)}</h1>
        <p class="post-summary">${escape(post.summary)}</p>
        ${tagList(post)}
      </header>
      <div class="post-body">${post.body.map(renderBlock).join('\n')}</div>
    </article>`,
  });
}
