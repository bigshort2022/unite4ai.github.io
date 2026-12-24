import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewsSnapshot, parsePublisherRss, refreshNews } from '../../../scripts/data-centers/refresh-news.mjs';

function rss(item) {
  return `<?xml version="1.0"?><rss version="2.0"><channel>${item}</channel></rss>`;
}

function article(slug, headline) {
  return `<item><title>${headline}</title><link>https://www.datacenterknowledge.com/news/${slug}</link>
    <pubDate>Tue, 24 Nov 2026 10:00:00 GMT</pubDate>
    <description><![CDATA[<item><title>Not a real article</title></item>]]></description></item>`;
}

const articleItem = {
  title: 'Planning & permits — a closer look',
  url: 'https://www.datacenterknowledge.com/news/planning',
  date: '2026-11-24T10:00:00.000Z',
};

const federalRule = {
  title: 'Policy for Data Center Development', pdf_url: 'https://www.govinfo.gov/content/pkg/FR-2026-11-24/pdf/2026-10001.pdf',
  publication_date: '2026-11-24', type: 'Proposed Rule', action: 'Notice of proposed rulemaking.',
};

test('RSS projects text only, ignoring markup inside descriptions and off-publisher links', () => {
  const xml = rss(article('planning', 'Planning &amp; permits &#x2014; a closer look') +
    article('spam', 'Bad link').replace('www.datacenterknowledge.com', 'www.datacenterknowledge.com.example'));
  assert.deepEqual(parsePublisherRss(xml, 'dck'), [articleItem]);
  assert.throws(() => parsePublisherRss(xml.slice(0, -8), 'dck'), /RSS/);
});

test('each source keeps its own last good data and date if the feed fails or unexpectedly has no matches', async () => {
  const initial = { sources: {
    dck: { asOf: '2026-11-24', items: [articleItem] },
    dcd: { asOf: '2026-11-24', items: [{ ...articleItem, url: 'https://www.datacenterdynamics.com/en/news/planning/' }] },
    'federal-register': { asOf: '2026-11-24', items: [] },
  } };
  const warn = [];
  const next = await refreshNews(initial, {
    asOf: '2026-11-25',
    warn: (message) => warn.push(message),
    fetchFeed: async (url) => {
      if (url.hostname === 'www.datacenterknowledge.com') return new Response('blocked', { status: 403 });
      if (url.hostname === 'www.datacenterdynamics.com') return new Response(rss(''));
      return Response.json({ results: [federalRule, {
        ...federalRule, title: 'Unrelated Power Trader; Notice That Initial Market-Based Rate Filing Mentions a Data Center',
      }], count: 2 });
    },
  });
  assert.equal(isNewsSnapshot(next), true);
  assert.equal(isNewsSnapshot({ ...next, sources: { ...next.sources, dck: { asOf: '2026-02-30', items: [articleItem] } } }), false);
  assert.deepEqual(next.sources.dck, initial.sources.dck);
  assert.deepEqual(next.sources.dcd, initial.sources.dcd);
  assert.deepEqual(next.sources['federal-register'], {
    asOf: '2026-11-25',
    items: [{ title: federalRule.title, url: federalRule.pdf_url, date: '2026-11-24', type: 'Proposed rule' }],
  });
  assert.equal(warn.length, 2);
});
