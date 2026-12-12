import {Readability} from '@mozilla/readability';
import {JSDOM} from 'jsdom';
import {SOURCES_CATALOG} from '../shared/sources.ts';
import type {ParsedArticleResponse, ReaderBlock} from '../shared/types.ts';

const ALLOWED_DOMAINS = new Set<string>(
  SOURCES_CATALOG.flatMap((s) => s.allowedDomains.map((d) => d.toLowerCase())),
);

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower === '169.254.169.254' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  // Block private IPv4 literals
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

export function isAllowedArticleUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (isPrivateOrBlockedHost(hostname)) {
      return null;
    }
    for (const domain of ALLOWED_DOMAINS) {
      if (hostname === domain || hostname.endsWith(`.${domain}`)) {
        return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeHttpImageUrl(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const resolved = new URL(raw.trim(), baseUrl);
    if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractBlocksFromArticleHtml(articleHtml: string): ReaderBlock[] {
  const dom = new JSDOM(`<!doctype html><html><body>${articleHtml}</body></html>`);
  const doc = dom.window.document;
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();

  const elements = doc.body.querySelectorAll('h2, h3, h4, p, blockquote, li');
  elements.forEach((el) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 18) return;
    if (seenText.has(text)) return;
    seenText.add(text);

    const tag = el.tagName.toLowerCase();
    let type: ReaderBlock['type'] = 'p';
    if (tag === 'h2') type = 'h2';
    else if (tag === 'h3' || tag === 'h4') type = 'h3';
    else if (tag === 'blockquote') type = 'blockquote';
    else if (tag === 'li') type = 'li';

    blocks.push({type, text});
  });

  return blocks.slice(0, 80);
}

const articleCache = new Map<string, {expiresAt: number; data: ParsedArticleResponse}>();

export async function extractReadableArticle(rawUrl: string): Promise<ParsedArticleResponse> {
  const validUrl = isAllowedArticleUrl(rawUrl);
  if (!validUrl) {
    throw new Error('URL nije dozvoljen za čitanje.');
  }

  const cached = articleCache.get(validUrl.toString());
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (validUrl.hostname === 'news.google.com') {
    return {
      title: '',
      byline: null,
      siteName: 'Bloomberg Adria Srbija',
      publishedTime: null,
      leadImage: null,
      excerpt: null,
      blocks: [],
      url: validUrl.toString(),
      fallbackOnly: true,
    };
  }

  let currentUrl: URL = validUrl;
  let response: Response | null = null;

  // Follow up to 3 validated redirects safely
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(currentUrl.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Xiaomi 17T Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'sr-RS,sr;q=0.9,en;q=0.8',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) break;
      const nextUrl = isAllowedArticleUrl(new URL(location, currentUrl).toString());
      if (!nextUrl) {
        throw new Error('Preusmeravanje ka nedozvoljenoj adresi je blokirano.');
      }
      currentUrl = nextUrl;
      continue;
    }

    response = res;
    break;
  }

  if (!response || !response.ok) {
    return {
      title: '',
      byline: null,
      siteName: currentUrl.hostname,
      publishedTime: null,
      leadImage: null,
      excerpt: null,
      blocks: [],
      url: currentUrl.toString(),
      fallbackOnly: true,
    };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    return {
      title: '',
      byline: null,
      siteName: currentUrl.hostname,
      publishedTime: null,
      leadImage: null,
      excerpt: null,
      blocks: [],
      url: currentUrl.toString(),
      fallbackOnly: true,
    };
  }

  const html = await response.text();
  const dom = new JSDOM(html, {url: currentUrl.toString()});
  const doc = dom.window.document;

  const ogImage =
    doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
    doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content');

  const leadImage = sanitizeHttpImageUrl(ogImage, currentUrl.toString());

  const reader = new Readability(doc);
  const article = reader.parse();

  if (!article || !article.content) {
    const fallbackResult: ParsedArticleResponse = {
      title: doc.title || '',
      byline: null,
      siteName: currentUrl.hostname,
      publishedTime: null,
      leadImage,
      excerpt: null,
      blocks: [],
      url: currentUrl.toString(),
      fallbackOnly: true,
    };
    return fallbackResult;
  }

  const rawByline = article.byline ? article.byline.trim() : null;
  const cleanByline = rawByline
    ? rawByline
        .replace(/(Pon|Uto|Sre|Čet|Pet|Sub|Ned),?\s*\d{1,2}\.\d{1,2}\.\d{4}\.?.*$/i, '')
        .replace(/Komentariši.*$/i, '')
        .trim()
    : null;

  const blocks = extractBlocksFromArticleHtml(article.content);
  const result: ParsedArticleResponse = {
    title: (article.title || doc.title || '').trim(),
    byline: cleanByline || null,
    siteName: article.siteName ? article.siteName.trim() : currentUrl.hostname,
    publishedTime: article.publishedTime || null,
    leadImage,
    excerpt: article.excerpt ? article.excerpt.trim() : null,
    blocks,
    url: currentUrl.toString(),
    fallbackOnly: blocks.length === 0,
  };

  articleCache.set(validUrl.toString(), {
    expiresAt: Date.now() + 15 * 60 * 1000,
    data: result,
  });

  return result;
}
