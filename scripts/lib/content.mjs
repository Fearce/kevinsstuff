import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { imageDimensions } from './media.mjs';
import { isSafeHref, linkTargets } from '../../src/blog.mjs';

function fail(path, message) {
  throw new Error(`${path}: ${message}`);
}

function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object');
}

function text(value, path) {
  if (typeof value !== 'string' || !value.trim()) fail(path, 'expected a non-empty string');
}

function list(value, path, minimum = 0) {
  if (!Array.isArray(value) || value.length < minimum) fail(path, `expected an array with at least ${minimum} item(s)`);
}

function url(value, path) {
  text(value, path);
  let parsed;
  try { parsed = new URL(value); } catch { fail(path, 'expected an absolute HTTP(S) URL'); }
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    fail(path, 'expected an HTTP(S) URL without credentials');
  }
}

function mediaPath(value, slug, path) {
  text(value, path);
  const segments = value.slice(1).split('/');
  if (!value.startsWith(`/media/${slug}/`) || !/^\/media\/[a-z0-9-]+\/[a-zA-Z0-9/_.-]+$/.test(value)
    || segments.some(part => !part || part === '..' || part === '.')) {
    fail(path, `expected a local file beneath /media/${slug}/ without traversal or URL encoding`);
  }
}

function number(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'expected a finite number');
}

function postText(value, path) {
  text(value, path);
  for (const href of linkTargets(value)) if (!isSafeHref(href)) fail(path, `unsafe link target: ${href}`);
}

function textList(value, path, minimum = 1) {
  list(value, path, minimum);
  value.forEach((item, index) => postText(item, `${path}[${index}]`));
}

function validateTable(block, path) {
  textList(block.head, `${path}.head`);
  list(block.rows, `${path}.rows`, 1);
  block.rows.forEach((row, index) => {
    textList(row, `${path}.rows[${index}]`);
    if (row.length !== block.head.length) fail(`${path}.rows[${index}]`, `expected ${block.head.length} cells to match the head`);
  });
  if (block.caption !== undefined) postText(block.caption, `${path}.caption`);
}

function validateStats(block, path) {
  list(block.items, `${path}.items`, 1);
  block.items.forEach((item, index) => {
    object(item, `${path}.items[${index}]`);
    for (const field of ['value', 'label']) text(item[field], `${path}.items[${index}].${field}`);
    if (item.detail !== undefined) postText(item.detail, `${path}.items[${index}].detail`);
  });
}

function validateChart(block, path) {
  text(block.title, `${path}.title`);
  if (block.caption !== undefined) postText(block.caption, `${path}.caption`);
  if (typeof block.unit !== 'string') fail(`${path}.unit`, 'expected a string (may be empty)');
  list(block.series, `${path}.series`, 1);
  if (block.series.length > 4) fail(`${path}.series`, 'at most 4 series; fold the rest into another chart');
  const keys = new Set();
  block.series.forEach((entry, index) => {
    object(entry, `${path}.series[${index}]`);
    text(entry.key, `${path}.series[${index}].key`);
    text(entry.label, `${path}.series[${index}].label`);
    if (keys.has(entry.key)) fail(`${path}.series[${index}].key`, `duplicate series key: ${entry.key}`);
    keys.add(entry.key);
  });
  list(block.rows, `${path}.rows`, 1);
  block.rows.forEach((row, index) => {
    const rowPath = `${path}.rows[${index}]`;
    object(row, rowPath);
    text(row.label, `${rowPath}.label`);
    object(row.values, `${rowPath}.values`);
    for (const key of keys) number(row.values[key], `${rowPath}.values.${key}`);
    if (row.total !== undefined) number(row.total, `${rowPath}.total`);
    if (row.range !== undefined) {
      list(row.range, `${rowPath}.range`, 2);
      row.range.forEach((value, end) => number(value, `${rowPath}.range[${end}]`));
      if (row.range.length !== 2 || row.range[0] > row.range[1]) fail(`${rowPath}.range`, 'expected [low, high]');
    }
    if (row.note !== undefined) postText(row.note, `${rowPath}.note`);
  });
  if (block.rows.some(row => row.total !== undefined)) text(block.totalLabel, `${path}.totalLabel`);
  if (block.rows.some(row => row.range !== undefined)) text(block.rangeLabel, `${path}.rangeLabel`);
}

function validateCode(block, path) {
  text(block.text, `${path}.text`);
  if (block.lang !== undefined) text(block.lang, `${path}.lang`);
  if (block.caption !== undefined) postText(block.caption, `${path}.caption`);
}

function validateBlock(block, path) {
  object(block, path);
  switch (block.type) {
    case 'p': case 'h2': return postText(block.text, `${path}.text`);
    case 'code': return validateCode(block, path);
    case 'list':
      if (block.ordered !== undefined && typeof block.ordered !== 'boolean') fail(`${path}.ordered`, 'expected true or false');
      return textList(block.items, `${path}.items`);
    case 'table':
      if (block.numeric !== undefined && typeof block.numeric !== 'boolean') fail(`${path}.numeric`, 'expected true or false');
      return validateTable(block, path);
    case 'stats': return validateStats(block, path);
    case 'chart': return validateChart(block, path);
    default: return fail(`${path}.type`, 'expected p, h2, code, list, table, stats or chart');
  }
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validatePosts(site, posts) {
  list(posts, 'posts');
  if (posts.length) {
    object(site.blog, 'site.blog');
    for (const field of ['heading', 'eyebrow', 'description']) text(site.blog[field], `site.blog.${field}`);
  }
  const slugs = new Set();
  posts.forEach((post, index) => {
    const path = post?.slug ? `blog/${post.slug}.json` : `posts[${index}]`;
    object(post, path);
    for (const field of ['slug', 'title', 'summary']) text(post[field], `${path}.${field}`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)) fail(`${path}.slug`, 'use lowercase letters, numbers and single hyphens');
    if (slugs.has(post.slug)) fail(`${path}.slug`, `duplicate slug: ${post.slug}`);
    slugs.add(post.slug);
    if (!validDate(post.date)) fail(`${path}.date`, 'expected a calendar date as YYYY-MM-DD');
    list(post.tags, `${path}.tags`);
    post.tags.forEach((tag, tagIndex) => text(tag, `${path}.tags[${tagIndex}]`));
    if (new Set(post.tags).size !== post.tags.length) fail(`${path}.tags`, 'tags must be unique');
    list(post.body, `${path}.body`, 1);
    post.body.forEach((block, blockIndex) => validateBlock(block, `${path}.body[${blockIndex}]`));
  });
  return [...posts].sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

export function validateContent(site, data, posts = []) {
  object(site, 'site');
  for (const field of ['name', 'title', 'description']) text(site[field], `site.${field}`);
  if (site.url !== undefined) url(site.url, 'site.url');
  if (site.location !== undefined) text(site.location, 'site.location');
  object(site.hero, 'site.hero');
  for (const field of ['eyebrow', 'headline', 'description']) text(site.hero[field], `site.hero.${field}`);
  object(site.about, 'site.about');
  text(site.about.heading, 'site.about.heading');
  list(site.about.paragraphs, 'site.about.paragraphs', 1);
  site.about.paragraphs.forEach((paragraph, index) => text(paragraph, `site.about.paragraphs[${index}]`));
  object(site.contact, 'site.contact');
  for (const field of ['heading', 'text', 'email']) text(site.contact[field], `site.contact.${field}`);
  if (!/^[^\s@<>"?&#]+@[^\s@<>"?&#]+\.[^\s@<>"?&#]+$/.test(site.contact.email)) fail('site.contact.email', 'expected an email address');
  list(site.contact.links, 'site.contact.links');
  site.contact.links.forEach((link, index) => {
    const path = `site.contact.links[${index}]`;
    object(link, path);
    text(link.label, `${path}.label`);
    url(link.url, `${path}.url`);
  });
  object(data, 'projects');
  list(data.projects, 'projects.projects', 1);
  const slugs = new Set();
  data.projects.forEach((project, index) => {
    const path = `projects.projects[${index}]`;
    object(project, path);
    for (const field of ['slug', 'name', 'tagline', 'description']) text(project[field], `${path}.${field}`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project.slug)) fail(`${path}.slug`, 'use lowercase letters, numbers and single hyphens');
    if (slugs.has(project.slug)) fail(`${path}.slug`, `duplicate slug: ${project.slug}`);
    slugs.add(project.slug);
    for (const field of ['year', 'category']) if (project[field] !== undefined) text(project[field], `${path}.${field}`);
    if (typeof project.order !== 'number' || !Number.isFinite(project.order)) fail(`${path}.order`, 'expected a finite number');
    if (project.features !== undefined) {
      list(project.features, `${path}.features`);
      project.features.forEach((feature, index) => text(feature, `${path}.features[${index}]`));
    }
    list(project.tags, `${path}.tags`);
    project.tags.forEach((tag, index) => text(tag, `${path}.tags[${index}]`));
    if (new Set(project.tags).size !== project.tags.length) fail(`${path}.tags`, 'tags must be unique');
    object(project.links, `${path}.links`);
    if (project.links.installation !== undefined && typeof project.links.installation !== 'boolean') {
      fail(`${path}.links.installation`, 'expected a boolean');
    }
    for (const field of ['live', 'repo']) if (project.links[field] !== undefined) url(project.links[field], `${path}.links.${field}`);
    object(project.media, `${path}.media`);
    if (!['image', 'video'].includes(project.media.type)) fail(`${path}.media.type`, 'expected image or video');
    text(project.media.alt, `${path}.media.alt`);
    mediaPath(project.media.src, project.slug, `${path}.media.src`);
    const imageTypes = /\.(avif|gif|jpe?g|png|svg|webp)$/i;
    const videoTypes = /\.(mp4|webm|ogv)$/i;
    if (!(project.media.type === 'image' ? imageTypes : videoTypes).test(project.media.src)) {
      fail(`${path}.media.src`, 'file extension must match the media type');
    }
    if (project.media.poster !== undefined) {
      mediaPath(project.media.poster, project.slug, `${path}.media.poster`);
      if (!imageTypes.test(project.media.poster)) fail(`${path}.media.poster`, 'expected an image file');
    }
  });
  return {
    site,
    projects: [...data.projects].sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug)),
    posts: validatePosts(site, posts),
  };
}

async function loadPosts(root) {
  const directory = resolve(root, 'content', 'blog');
  let files;
  try { files = (await readdir(directory)).filter(file => file.endsWith('.json')).sort(); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  return Promise.all(files.map(async file => {
    let post;
    try { post = JSON.parse(await readFile(resolve(directory, file), 'utf8')); }
    catch (error) { throw new Error(`Cannot read content/blog/${file}: ${error.message}`); }
    if (post?.slug !== file.slice(0, -'.json'.length)) fail(`content/blog/${file}`, 'the file name must be the post slug');
    return post;
  }));
}

export async function loadContent(root) {
  async function json(file) {
    try { return JSON.parse(await readFile(resolve(root, 'content', file), 'utf8')); }
    catch (error) { throw new Error(`Cannot read content/${file}: ${error.message}`); }
  }
  const [site, data] = await Promise.all([json('site.json'), json('projects.json')]);
  const content = validateContent(site, data, await loadPosts(root));
  for (const project of content.projects) {
    for (const asset of [project.media.src, project.media.poster].filter(Boolean)) {
      const file = resolve(root, 'public', asset.slice(1));
      try {
        if (!(await stat(file)).isFile()) throw new Error('not a file');
      } catch { throw new Error(`Missing media for ${project.slug}: public${asset}`); }
    }
    const preview = project.media.type === 'image' ? project.media.src : project.media.poster;
    project.media.dimensions = preview
      ? await imageDimensions(resolve(root, 'public', preview.slice(1)))
      : undefined;
  }
  return content;
}
