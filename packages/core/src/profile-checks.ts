const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”' };

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/\\([\\`*_{}[\]()#+\-.!$~])/g, '$1')
    .replace(/[*_`]+/g, '')
    .replace(/\s+/g, ' ')
    // Removed inline tags leave a space before punctuation: `<b>credits</b>, then`.
    .replace(/ ([,.;:!?%)\]])/g, '$1')
    .trim();
}

function decodeEntity(entity: string): string {
  const numeric = /^&#(?:(\d+)|x([0-9a-f]+));$/i.exec(entity);
  if (!numeric) return ENTITIES[entity.toLowerCase()] ?? ' ';
  const code = numeric[1] !== undefined ? Number(numeric[1]) : parseInt(numeric[2], 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
}

/** Visible text of a fetched page: tags and scripts removed for HTML, markdown kept as text. */
export function pageText(body: string, contentType: string): string {
  if (!/html/i.test(contentType)) return body;
  return body
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    // Comments are not text and never separate words (React splits text nodes with <!-- -->).
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, decodeEntity);
}

/** True when the whole quote appears in the page after whitespace and formatting normalization. */
export function quotePresent(body: string, contentType: string, quote: string): boolean {
  const needle = normalize(quote);
  return needle.length > 0 && normalize(pageText(body, contentType)).includes(needle);
}

/** One reading of an evidence page. `complete` means all its text was read, so an absent quote is really absent. */
export interface PageLook { body: string; type: string; complete: boolean }
export interface QuoteCheck { status: 'found' | 'missing' | 'unread'; reason?: string }

/**
 * Tries each reading in order until the quote is found. A look that cannot read the page returns
 * the reason. `missing` needs a complete reading; otherwise the result is `unread`, never `missing`.
 */
export async function checkQuote(quote: string, looks: (() => Promise<PageLook | string>)[]): Promise<QuoteCheck> {
  let complete = false;
  let reason = 'page text could not be read in full';
  for (const look of looks) {
    const page = await look();
    if (typeof page === 'string') { reason = page; continue; }
    if (quotePresent(page.body, page.type, quote)) return { status: 'found' };
    complete ||= page.complete;
  }
  return complete ? { status: 'missing' } : { status: 'unread', reason };
}

/** A link that opens the page and highlights the start of the quote (Chrome, Edge, Safari). */
export function highlightUrl(url: string, quote: string): string {
  const start = quote.replace(/\s+/g, ' ').trim().split(' ').slice(0, 10).join(' ');
  return `${url.split('#')[0]}#:~:text=${encodeURIComponent(start).replace(/-/g, '%2D')}`;
}

export interface PassiveObservation {
  url: string;
  tls: { authorized: boolean; validTo: string; subjectAltNames: string[] } | null;
  headers: Record<string, string> | null;
  securityTxt: boolean | null;
}
export type PassiveOutcome = 'pass' | 'fail' | 'unknown';

function hostMatches(host: string, san: string): boolean {
  const name = san.replace(/^DNS:/, '').toLowerCase();
  if (name.startsWith('*.')) {
    const rest = host.slice(host.indexOf('.') + 1);
    return host.includes('.') && rest === name.slice(2);
  }
  return host === name;
}

/** `max-age=0` tells browsers to forget the policy, so it does not count. */
function hstsEnabled(header: string | undefined): boolean {
  return Number(/(?:^|;)\s*max-age\s*=\s*"?(\d+)/i.exec(header ?? '')?.[1] ?? 0) > 0;
}

/** Evaluates passive observations for three security criteria. Only collected evidence produces pass or fail. */
export function evaluatePassive(o: PassiveObservation, now: Date): Record<'https-certificate' | 'security-headers' | 'security-contact', PassiveOutcome> {
  const host = new URL(o.url).hostname.toLowerCase().replace(/\.$/, '');
  const expires = o.tls === null ? NaN : new Date(o.tls.validTo).valueOf();
  const certificate: PassiveOutcome = o.tls === null || Number.isNaN(expires) ? 'unknown'
    : o.tls.authorized && expires > now.valueOf() && o.tls.subjectAltNames.some((s) => hostMatches(host, s)) ? 'pass' : 'fail';
  const h = o.headers;
  const headers: PassiveOutcome = h === null ? 'unknown'
    : hstsEnabled(h['strict-transport-security']) && (h['content-security-policy'] || h['x-content-type-options']) ? 'pass' : 'fail';
  // A missing security.txt does not prove there is no disclosure policy; researchers decide that from the docs.
  const contact: PassiveOutcome = o.securityTxt === true ? 'pass' : 'unknown';
  return { 'https-certificate': certificate, 'security-headers': headers, 'security-contact': contact };
}
