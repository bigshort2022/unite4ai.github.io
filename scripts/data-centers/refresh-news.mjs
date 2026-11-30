import { readFile, rename, rm, writeFile } from 'node:fs/promises';

const snapshotPath = new URL('../../apps/web/src/data/data-centers-news.json', import.meta.url);
const registerUrl = new URL('https://www.federalregister.gov/api/v1/documents.json');
registerUrl.search = new URLSearchParams([
  ['conditions[term]', '"data center"'], ['order', 'relevance'], ['per_page', '100'],
  ...['title', 'pdf_url', 'publication_date', 'type', 'action', 'subtype'].map((field) => ['fields[]', field]),
]);

const sources = {
  dck: { url: new URL('https://www.datacenterknowledge.com/rss.xml'), path: /^\/[^/]+\/[^/]+\/?$/, limit: 8 },
  dcd: { url: new URL('https://www.datacenterdynamics.com/en/rss/'), path: /^\/en\/news\/[^/]+\/?$/, limit: 8 },
  'federal-register': {
    url: registerUrl, linkHost: 'www.govinfo.gov', path: /^\/content\/pkg\/FR-\d{4}-\d{2}-\d{2}\/pdf\/\d{4}-\d+\.pdf$/, limit: 8,
  },
};

const namedEntities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const invalidText = /[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u;
// Keep the original headline or omit it; don't republish facility capacity figures.
const capacity = /\d\s*(?:(?:[kmgpt]w(?:h)?|mva)\b|(?:kilo|mega|giga|tera)watts?\b|gpus?\b)/iu;

function decodeXml(text) {
  return text.replace(/&(#x[\da-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, entity) => {
    if (entity[0] !== '#') return namedEntities[entity];
    const hex = entity[1] === 'x';
    const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point) : '\u0000';
  });
}

function validTitle(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 500 &&
    value === value.replace(/\s+/g, ' ').trim() && !invalidText.test(value);
}

function cleanTitle(value) {
  if (typeof value !== 'string') return null;
  const title = value.replace(/[\t\n\r ]+/g, ' ').trim();
  return validTitle(title) ? title : null;
}

function validDate(value, timestamp = false) {
  if (typeof value !== 'string' || !(timestamp
    ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
    : /^\d{4}-\d{2}-\d{2}$/).test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

function articleUrl(value, source) {
  if (typeof value !== 'string' || !value.startsWith('https://') || /[\s\\\p{Cc}]/u.test(value)) return null;
  const url = URL.parse(value);
  const host = source.linkHost ?? source.url.hostname;
  if (!url || url.hostname.replace(/^www\./, '') !== host.replace(/^www\./, '') ||
    url.username || url.password || url.port || !source.path.test(url.pathname)) return null;
  return url.href;
}

// Project the direct title, link and pubDate children of RSS 2.0 items. Tokenizing
// comments and CDATA prevents text inside descriptions from looking like real items.
export function parsePublisherRss(xml, sourceId) {
  const source = sources[sourceId];
  const tokens = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)(?:[^<>"']|"[^"<>]*"|'[^'<>]*')*>|([^<]+)/gy;
  const stack = [];
  const items = [];
  let channel = false;
  let item;
  let field;
  let fieldValue;
  while (tokens.lastIndex < xml.length) {
    const token = tokens.exec(xml);
    if (!token) throw new Error('Malformed RSS XML');
    const [text, cdata, close, tag, plain] = token;
    if (!tag) {
      if (field && (cdata !== undefined || plain !== undefined)) fieldValue += cdata ?? decodeXml(plain);
      if (!stack.length && (cdata !== undefined || plain?.trim())) throw new Error('Text outside RSS feed');
      continue;
    }
    const depth = stack.length;
    if (close) {
      if (tag !== stack.pop()) throw new Error('Mismatched RSS tags');
      if (depth === 4 && field) {
        item[field] = fieldValue;
        field = undefined;
      }
      if (depth === 3 && item) {
        const title = cleanTitle(item.title);
        const url = articleUrl(item.link?.trim(), source);
        // The two feeds supply publication dates with explicit time zones.
        const pubDate = item.pubDate?.trim();
        const time = pubDate && /(?:GMT|UTC|[+-]\d{4})$/i.test(pubDate) ? Date.parse(pubDate) : NaN;
        if (title && !capacity.test(title) && url && Number.isFinite(time)) {
          const date = new Date(time).toISOString();
          if (validDate(date, true)) items.push({ title, url, date });
        }
        item = undefined;
      }
    } else {
      if (depth === 0 && (tag !== 'rss' || channel)) throw new Error('Expected one RSS feed');
      if (depth === 1 && tag === 'channel' && !text.endsWith('/>')) {
        if (channel) throw new Error('Expected one RSS channel');
        channel = true;
      }
      if (text.endsWith('/>')) continue;
      if (field) throw new Error('Unexpected markup in RSS item field');
      if (depth === 2 && tag === 'item' && stack[1] === 'channel') item = {};
      if (depth === 3 && item && ['title', 'link', 'pubDate'].includes(tag)) {
        if (Object.hasOwn(item, tag)) throw new Error('Duplicate RSS item field');
        field = tag;
        fieldValue = '';
      }
      stack.push(tag);
    }
  }
  if (stack.length || !channel) throw new Error('Incomplete RSS feed');
  return items;
}

function federalType(document) {
  const action = typeof document.action === 'string' ? document.action.toLowerCase() : '';
  switch (document.type) {
    case 'Proposed Rule': return 'Proposed rule';
    case 'Rule':
      if (/\bdirect final rule\b/.test(action)) return 'Direct final rule';
      if (/\binterim (?:final )?rule\b/.test(action)) return 'Interim rule';
      return /\bfinal rule\b/.test(action) ? 'Final rule' : 'Rule';
    case 'Notice': return 'Notice';
    case 'Presidential Document': return document.subtype === 'Executive Order' ? 'Executive order' : 'Presidential document';
    default: return null;
  }
}

function parseFederalRegister(feed) {
  if (!Array.isArray(feed?.results)) throw new Error('Invalid Federal Register response');
  return feed.results.flatMap((document) => {
    const title = cleanTitle(document?.title);
    // The API also searches body text. Require a title match and exclude uses of
    // the term unrelated to sector rules and policy, such as an exchange moving
    // its own servers or an energy trader's routine rate filing.
    if (!title || capacity.test(title) || !/\bdata[ -]centers?\b/i.test(title) ||
      /^Self-Regulatory Organizations;|\b(?:national flight data center|emergency medical services for children data center|market.based rate filing)\b/i.test(title)) return [];
    const date = document.publication_date;
    const url = articleUrl(document.pdf_url, sources['federal-register']);
    const type = federalType(document);
    return url && type && validDate(date) ? [{ title, url, date, type }] : [];
  });
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isNewsSnapshot(value) {
  if (!isRecord(value) || Object.keys(value).length !== 1 || !isRecord(value.sources) ||
    Object.keys(value.sources).length !== Object.keys(sources).length) return false;
  return Object.entries(sources).every(([id, source]) => {
    const slice = value.sources[id];
    const legal = id === 'federal-register';
    return isRecord(slice) && Object.keys(slice).length === 2 && Array.isArray(slice.items) &&
      (validDate(slice.asOf) || (slice.asOf === null && slice.items.length === 0)) &&
      slice.items.length <= source.limit && slice.items.every((item) => isRecord(item) &&
        Object.keys(item).length === (legal ? 4 : 3) && validTitle(item.title) &&
        typeof item.url === 'string' && articleUrl(item.url, source) === item.url &&
        validDate(item.date, !legal) && !capacity.test(item.title) && (!legal || validTitle(item.type)));
  });
}

export async function refreshNews(previous, {
  asOf = new Date().toISOString().slice(0, 10), fetchFeed = fetch, warn = console.warn,
} = {}) {
  const slices = await Promise.all(Object.entries(sources).map(async ([id, source]) => {
    try {
      const response = await fetchFeed(source.url, {
        headers: { accept: id === 'federal-register' ? 'application/json' : 'application/rss+xml, application/xml' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const items = id === 'federal-register' ? parseFederalRegister(await response.json())
        : parsePublisherRss(await response.text(), id);
      if (items.length === 0) throw new Error('No matching items (unconfirmed empty feed)');
      items.sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
      const seen = new Set();
      return [id, { asOf, items: items.filter(({ url }) => !seen.has(url) && seen.add(url)).slice(0, source.limit) }];
    } catch (error) {
      warn(`${id}: ${error.message}; retaining last good data (${previous.sources[id].asOf ?? 'none'})`);
      return [id, previous.sources[id]];
    }
  }));
  return slices.every(([id, slice]) => slice === previous.sources[id]) ? previous : { sources: Object.fromEntries(slices) };
}

if (import.meta.main) {
  let previous;
  try {
    previous = JSON.parse(await readFile(snapshotPath, 'utf8'));
    if (!isNewsSnapshot(previous)) throw new Error('Invalid saved data-center digest snapshot');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    previous = { sources: Object.fromEntries(Object.keys(sources).map((id) => [id, { asOf: null, items: [] }])) };
  }
  const next = await refreshNews(previous);
  if (next !== previous) {
    const temporary = new URL(`${snapshotPath.href}.${process.pid}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(next, null, 2) + '\n');
      await rename(temporary, snapshotPath);
    } finally {
      await rm(temporary, { force: true });
    }
  } else if (Object.values(previous.sources).every(({ asOf }) => asOf === null)) {
    throw new Error('No data-center digest source has a saved snapshot');
  }
  for (const [id, { asOf, items }] of Object.entries(next.sources)) {
    console.log(`${id}: ${items.length} saved items (as of ${asOf ?? 'unavailable'})`);
  }
}
