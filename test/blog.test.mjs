import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateContent, loadContent } from '../scripts/lib/content.mjs';
import { formatDate, inline, readingMinutes, renderBlogIndex, renderPost } from '../src/blog.mjs';
import { render } from '../src/render.mjs';

const assets = { css: '/assets/styles.css', js: '/assets/main.js' };

function fixture() {
  const site = { name: 'Test', title: 'Test portfolio', description: 'A test description', hero: { eyebrow: 'A test', headline: 'Sample headline', description: 'Sample introduction' }, about: { heading: 'About', paragraphs: ['A paragraph'] }, contact: { heading: 'Contact', text: 'Say hello', email: 'hello@example.com', links: [] }, blog: { heading: 'Blog', eyebrow: 'Notes', description: 'Small things.' } };
  const data = { projects: [{ slug: 'one', name: 'One', tagline: 'Test tagline', description: 'Test description', tags: ['Test'], links: {}, media: { type: 'image', src: '/media/one/screenshot.webp', alt: 'Test screenshot' }, order: 1 }] };
  const chart = {
    type: 'chart', title: 'Gain by spec', unit: '%', totalLabel: 'Measured total', rangeLabel: '95% interval',
    series: [{ key: 'hits', label: 'Own hits' }, { key: 'rest', label: 'Rest of damage' }],
    rows: [
      { label: 'Fury Warrior', values: { hits: 11, rest: 10 }, total: 23, range: [17, 30], note: '40 characters' },
      { label: 'Feral Druid', values: { hits: 0, rest: -2 } },
    ],
  };
  const posts = [
    { slug: 'older', title: 'Older post', date: '2026-11-01', summary: 'Older summary', tags: [], body: [{ type: 'p', text: 'Hello' }] },
    { slug: 'newer', title: 'Newer <post>', date: '2026-12-14', summary: 'Newer summary', tags: ['Data'], body: [
      { type: 'stats', items: [{ value: '+23%', label: 'Warriors', detail: 'likely +17 to +30%' }] },
      { type: 'h2', text: 'Method' },
      { type: 'list', items: ['One **bold** step', 'A [link](https://example.com/x)'] },
      { type: 'table', numeric: true, caption: 'Numbers', head: ['Spec', 'Gain'], rows: [['Fury', '+23%']] },
      { type: 'code', lang: 'vow', caption: 'Contract example', text: 'pub fn ok(x: u32) -> bool\n    requires x < 10\n{\n    x < 10\n}' },
      chart,
    ] },
  ];
  return { site, data, posts };
}

test('posts sort newest first and the blog copy is required once a post exists', () => {
  const { site, data, posts } = fixture();
  assert.deepEqual(validateContent(site, data, posts).posts.map(post => post.slug), ['newer', 'older']);
  delete site.blog;
  assert.throws(() => validateContent(site, data, posts), /site\.blog/);
  assert.doesNotThrow(() => validateContent(site, data, []));
});

test('invalid posts fail with the path of the broken field', () => {
  const cases = [
    [posts => { posts[0].date = '2026-02-30'; }, /older\.json\.date/],
    [posts => { posts[1].slug = 'older'; }, /duplicate slug: older/],
    [posts => { posts[0].body = [{ type: 'quote', text: 'x' }]; }, /body\[0\]\.type/],
    [posts => { posts[1].body[3].rows = [['Fury']]; }, /rows\[0\].*2 cells/],
    [posts => { delete posts[1].body[5].rows[1].values.rest; }, /rows\[1\]\.values\.rest/],
    [posts => { posts[1].body[5].rows[0].range = [30, 17]; }, /range/],
    [posts => { delete posts[1].body[5].totalLabel; }, /totalLabel/],
    [posts => { posts[1].body[4].text = '   '; }, /body\[4\]\.text/],
    [posts => { posts[0].body[0].text = 'Click [here](javascript:alert(1))'; }, /unsafe link target/],
    [posts => { posts[0].body[0].text = 'A [link](//evil.example)'; }, /unsafe link target/],
  ];
  for (const [mutate, message] of cases) {
    const { site, data, posts } = fixture();
    mutate(posts);
    assert.throws(() => validateContent(site, data, posts), message);
  }
});

test('inline markup renders bold, code and links and escapes everything else', () => {
  assert.equal(inline('a **b** `c` <d>'), 'a <strong>b</strong> <code>c</code> &lt;d&gt;');
  assert.equal(inline('[home](/blog/)'), '<a href="/blog/">home</a>');
  assert.match(inline('[WCL](https://example.com/a?b=1&c=2)'), /href="https:\/\/example\.com\/a\?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">WCL<span class="sr-only"> \(opens in a new tab\)<\/span><\/a>/);
  assert.throws(() => inline('[x](javascript:alert(1))'), /Unsafe link/);
});

test('dates and reading time are derived from the post', () => {
  assert.equal(formatDate('2026-12-04'), '4 December 2026');
  const { posts } = fixture();
  assert.equal(readingMinutes(posts[0]), 1);
  assert.equal(readingMinutes({ summary: '', body: [{ type: 'p', text: 'word '.repeat(660) }] }), 3);
});

test('the top bar puts Blog between About and Contact, and only when there are posts', () => {
  const { site, data, posts } = fixture();
  const home = render(validateContent(site, data, posts), assets);
  assert.match(home, /<a href="#about">About<\/a><a href="\/blog\/">Blog<\/a><a href="#contact">Contact/);
  assert.doesNotMatch(render(validateContent(site, data, []), assets), /href="\/blog\/"/);
  const index = renderBlogIndex(validateContent(site, data, posts), assets);
  assert.match(index, /<a href="\/#about">About<\/a><a href="\/blog\/" aria-current="page">Blog<\/a><a href="\/#contact">Contact/);
  assert.match(index, /<a class="wordmark" href="\/"/);
  assert.doesNotMatch(index, /<script src=/);
});

test('every page starts dark and carries the theme toggle, also without main.js', () => {
  const { site, data, posts } = fixture();
  const content = validateContent(site, data, posts);
  for (const html of [render(content, assets), renderBlogIndex(content, assets), renderPost(content, content.posts[0], assets)]) {
    assert.match(html, /<html lang="en" data-theme="dark"/);
    assert.match(html, /<meta name="theme-color" content="#121614">/);
    assert.match(html, /<script>\(\(\)=>\{const r=document\.documentElement/);
    assert.match(html, /<button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch to light theme"/);
  }
});

test('the blog index lists every post newest first with escaped titles', () => {
  const { site, data, posts } = fixture();
  const html = renderBlogIndex(validateContent(site, data, posts), assets);
  const order = [...html.matchAll(/<h3 id="post-([a-z]+)"/g)].map(match => match[1]);
  assert.deepEqual(order, ['newer', 'older']);
  assert.match(html, /Newer &lt;post&gt;/);
  assert.match(html, /<time datetime="2026-12-14">14 December 2026<\/time>/);
  assert.match(html, /02 posts \/ newest first/);
});

test('a post renders its blocks, and its chart has a legend, labelled rows, tooltips and a table', () => {
  const { site, data, posts } = fixture();
  const content = validateContent(site, data, posts);
  const html = renderPost(content, content.posts[0], assets);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.match(html, /<h1 id="post-title">Newer &lt;post&gt;<\/h1>/);
  assert.match(html, /<span class="post-stat-value">\+23%<\/span>/);
  assert.match(html, /<li>One <strong>bold<\/strong> step<\/li>/);
  assert.match(html, /<table class="post-table post-table--numeric">/);
  assert.match(html, /<figure class="post-figure post-code">.*<span class="post-code-lang">vow<\/span>.*<pre tabindex="0"><code>pub fn ok\(x: u32\) -&gt; bool\n    requires x &lt; 10/s);
  assert.match(html, /<ul class="chart-legend">.*Own hits.*Rest of damage.*Measured total.*95% interval/s);
  assert.match(html, /aria-label="Fury Warrior: Own hits \+11\.0%, Rest of damage \+10\.0%, Measured total \+23\.0%, 95% interval \+17\.0% to \+30\.0%"/);
  assert.equal((html.match(/class="chart-tip" role="tooltip"/g) || []).length, 2);
  assert.match(html, /<details class="chart-data"><summary>Show the numbers as a table<\/summary>/);
  assert.match(html, /<th scope="row">Feral Druid<\/th><td>0\.0%<\/td><td>−2\.0%<\/td><td>—<\/td><td>—<\/td><td>—<\/td>/);
});

test('chart bars stack from zero, negatives extend left, and only the outer segment is rounded', () => {
  const { site, data, posts } = fixture();
  const content = validateContent(site, data, posts);
  const html = renderPost(content, content.posts[0], assets);
  const [fury, feral] = html.split('<li class="chart-row"').slice(1);
  // Domain −5..30 in steps of 5: zero sits at 14.29 %.
  assert.match(fury, /chart-bar chart-bar--0" style="left:14\.29%;width:31\.43%"/);
  assert.match(fury, /chart-bar chart-bar--1 chart-bar--end" style="left:45\.71%;width:28\.57%"/);
  assert.match(fury, /chart-total" style="left:80\.00%"/);
  assert.match(fury, /chart-range" style="left:62\.86%;width:37\.14%"/);
  assert.doesNotMatch(feral, /chart-bar--0/);
  assert.match(feral, /chart-bar chart-bar--1 chart-bar--negative chart-bar--end" style="left:8\.57%;width:5\.71%"/);
  assert.match(html, /--chart-intervals: 7/);
  // Every second tick, counted from zero, is minor so narrow screens can drop its label.
  assert.match(html, /<span class="chart-tick chart-tick--minor" style="left:0\.00%"><span>−5%<\/span>/);
  assert.match(html, /<span class="chart-tick chart-tick--zero" style="left:14\.29%"><span>0%<\/span>/);
  assert.match(html, /<span class="chart-tick" style="left:42\.86%"><span>\+10%<\/span>/);
});

test('posts load from content/blog and a file must be named after its slug', async () => {
  const root = await mkdtemp(join(tmpdir(), 'kevinsstuff-blog-'));
  try {
    const { site, data, posts } = fixture();
    await mkdir(join(root, 'content', 'blog'), { recursive: true });
    await mkdir(join(root, 'public', 'media', 'one'), { recursive: true });
    await writeFile(join(root, 'public', 'media', 'one', 'screenshot.webp'), '');
    await writeFile(join(root, 'content', 'site.json'), JSON.stringify(site));
    await writeFile(join(root, 'content', 'projects.json'), JSON.stringify(data));
    await writeFile(join(root, 'content', 'blog', 'older.json'), JSON.stringify(posts[0]));
    assert.deepEqual((await loadContent(root)).posts.map(post => post.slug), ['older']);
    await writeFile(join(root, 'content', 'blog', 'renamed.json'), JSON.stringify(posts[1]));
    await assert.rejects(loadContent(root), /renamed\.json: the file name must be the post slug/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
