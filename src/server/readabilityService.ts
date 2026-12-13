import {Readability} from '@mozilla/readability';
import {GoogleDecoder} from 'google-news-url-decoder';
import {cleanDecodedText} from '../shared/htmlEntities.ts';
import {SOURCES_CATALOG} from '../shared/sources.ts';
import type {ParsedArticleResponse, ReaderBlock} from '../shared/types.ts';

const ALLOWED_DOMAINS = new Set<string>(
  SOURCES_CATALOG.flatMap((s) => s.allowedDomains.map((d) => d.toLowerCase())),
);
const googleDecoder = new GoogleDecoder();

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

function extractBlocksRegex(html: string): ReaderBlock[] {
  const cleanedHtml = html
    .replace(/<(script|style|nav|footer|header|aside|noscript|svg)[\s\S]*?<\/\1>/gi, ' ');
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();
  const tagRegex = /<(h2|h3|h4|p|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;

  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(cleanedHtml)) !== null) {
    const tag = match[1].toLowerCase();
    const rawText = cleanDecodedText(match[2].replace(/<[^>]+>/g, ' '));
    if (rawText.length < 24 || seenText.has(rawText)) continue;
    seenText.add(rawText);

    let type: ReaderBlock['type'] = 'p';
    if (tag === 'h2') type = 'h2';
    else if (tag === 'h3' || tag === 'h4') type = 'h3';
    else if (tag === 'blockquote') type = 'blockquote';
    else if (tag === 'li') type = 'li';

    blocks.push({type, text: rawText});
    if (blocks.length >= 80) break;
  }

  return blocks;
}

function extractMetaRegex(html: string, attr: string, value: string): string | null {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attr}=["']${escaped}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    'i',
  );
  const re2 = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attr}=["']${escaped}["'][^>]*>`,
    'i',
  );
  return (html.match(re1)?.[1] || html.match(re2)?.[1] || null);
}

function extractBlocksFromArticleHtml(
  articleHtml: string,
  JSDOMClass: typeof import('jsdom').JSDOM,
): ReaderBlock[] {
  const dom = new JSDOMClass(`<!doctype html><html><body>${articleHtml}</body></html>`);
  const doc = dom.window.document;
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();

  const elements = doc.body.querySelectorAll('h2, h3, h4, p, blockquote, li');
  elements.forEach((el) => {
    const text = cleanDecodedText(el.textContent || '');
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

  let readableUrl = validUrl;
  if (readableUrl.hostname === 'news.google.com') {
    try {
      const decoded = await googleDecoder.decode(readableUrl.toString());
      if (decoded.status && decoded.decoded_url) {
        const originalUrl = isAllowedArticleUrl(decoded.decoded_url);
        if (originalUrl) readableUrl = originalUrl;
      }
    } catch {
      // Preserve the Google News URL when decoding is unavailable.
    }
  }

  const cached = articleCache.get(readableUrl.toString());
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }
  if (readableUrl.hostname === 'news.google.com') {
    return {
      title: '',
      byline: null,
      siteName: 'Google News',
      publishedTime: null,
      leadImage: null,
      excerpt: null,
      blocks: [],
      url: readableUrl.toString(),
      fallbackOnly: true,
    };
  }

  let currentUrl: URL = readableUrl;
  let response: Response | null = null;

  // Follow up to 3 validated redirects safely
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(currentUrl.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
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

  let result: ParsedArticleResponse;
  try {
    const {JSDOM} = await import('jsdom');
    const dom = new JSDOM(html, {url: currentUrl.toString()});
    const doc = dom.window.document;

    const ogImage =
      doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
      doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content');

    const leadImage = sanitizeHttpImageUrl(ogImage, currentUrl.toString());

    const isTanjug =
      currentUrl.hostname === 'tanjug.rs' || currentUrl.hostname.endsWith('.tanjug.rs');
    const isB92 =
      currentUrl.hostname === 'b92.net' || currentUrl.hostname.endsWith('.b92.net');
    const isBlic =
      currentUrl.hostname === 'blic.rs' || currentUrl.hostname.endsWith('.blic.rs');

    if (isTanjug || isB92 || isBlic) {
      const container = doc.querySelector(isBlic ? '.article__text' : '.single-news-content');
      if (container) {
        container
          .querySelectorAll(
            '.full-news-label, .single-news-tags, .tags-wrapper, .tags-box, .google-source-wrapper, .banner, .banner-wrapper, .wrapperAd, .single-news-share, .single-news-comments, .comments-title, .btn-center, .related-news, .related-articles, .article__author, .audio-player, .article__related, .article__images, .pulsembed_embed, .news__image, article.news, script, style',
          )
          .forEach((el) => el.remove());

        if (isB92) {
          container.querySelectorAll('li').forEach((li) => {
            const link = li.children.length === 1 && li.children[0].tagName === 'A'
              ? li.children[0]
              : null;
            if (link && (li.textContent || '').trim() === (link.textContent || '').trim()) {
              li.remove();
            }
          });
        }

        if (isBlic) {
          container.querySelectorAll('p, li').forEach((node) => {
            const nodeText = cleanDecodedText(node.textContent || '');
            if (!nodeText || /^BONUS VIDEO\s*:/i.test(nodeText)) {
              node.remove();
              return;
            }
            const anchors = node.querySelectorAll('a');
            if (anchors.length === 1) {
              const linkText = cleanDecodedText(anchors[0].textContent || '');
              const linkRatio = linkText.length / Math.max(1, nodeText.length);
              if (
                linkText &&
                (linkRatio >= 0.85 ||
                  (linkText.length >= 25 && /pratite u našem (?:blogu|uživo)/i.test(nodeText)))
              ) {
                node.remove();
              }
            }
          });
        }

        const blocks = extractBlocksFromArticleHtml(container.innerHTML, JSDOM).filter((b) => {
          if (isB92) {
            if (/^Tražite još vesti za temu\b/i.test(b.text)) return false;
            if (/^Sve najnovije (?:vesti|informacije)\b.*\bB92\.net UŽIVO/i.test(b.text)) return false;
          }
          if (isBlic && /^BONUS VIDEO\s*:/i.test(b.text)) {
            return false;
          }
          return true;
        });

        if (isB92) {
          const leadDesc = cleanDecodedText(
            doc.querySelector('.single-news-short-description')?.textContent || '',
          );
          if (
            leadDesc.length >= 20 &&
            (!blocks[0] || !blocks[0].text.toLowerCase().startsWith(leadDesc.slice(0, 40).toLowerCase()))
          ) {
            blocks.unshift({type: 'p', text: leadDesc});
          }
        }

        if (blocks.length > 0) {
          const h1Clone = doc
            .querySelector('h1.single-news-title, h1.article__title, h1')
            ?.cloneNode(true) as Element | undefined;
          h1Clone?.querySelectorAll('.live-label, .live-dot').forEach((el) => el.remove());
          const rawTitle =
            h1Clone?.textContent ||
            doc.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
            doc.title ||
            '';
          let rawAuthor = '';
          if (isB92) {
            rawAuthor = cleanDecodedText(
              doc.querySelector('.single-news-author, .author-source')?.textContent || '',
            )
              .replace(/^(Autor|Izvor)\s*:\s*/i, '')
              .trim();
          } else if (isBlic) {
            rawAuthor = cleanDecodedText(
              doc.querySelector('.article__author-name')?.textContent || '',
            );
          }
          result = {
            title: cleanDecodedText(rawTitle),
            byline: rawAuthor || null,
            siteName: isTanjug ? 'Tanjug' : isB92 ? 'B92' : 'Blic',
            publishedTime:
              doc.querySelector('meta[property="article:published_time"]')?.getAttribute('content') ||
              null,
            leadImage,
            excerpt: null,
            blocks: blocks.slice(0, 80),
            url: currentUrl.toString(),
            fallbackOnly: false,
          };
          articleCache.set(readableUrl.toString(), {
            expiresAt: Date.now() + 15 * 60 * 1000,
            data: result,
          });
          return result;
        }
      }
    }

    doc
      .querySelectorAll(
        '.latest-sidebar, .latest-news-sidebar, .sidebar, .news-slider, .news-item-title, .news-item-time, .news-item-description, .news-box, .news-list-carousel, article.news-item, article.news, .single-related-news, .single-category-box, .other-news-wrapper, .single-news-tags, .tags-box, .single-news-share, .single-news-comments, .google-source-wrapper, .banner, .banner-wrapper, .wrapperAd, .full-news-label, .tags-wrapper, .related-news, .related-articles, .article__related, .article__images, .audio-player, .pulsembed_embed, .exchange__widget',
      )
      .forEach((el) => el.remove());

    const reader = new Readability(doc);
    const article = reader.parse();

    if (!article || !article.content) {
      return {
        title: cleanDecodedText(doc.title || ''),
        byline: null,
        siteName: currentUrl.hostname,
        publishedTime: null,
        leadImage,
        excerpt: null,
        blocks: [],
        url: currentUrl.toString(),
        fallbackOnly: true,
      };
    }

    const rawByline = article.byline ? cleanDecodedText(article.byline) : null;
    const cleanByline = rawByline
      ? rawByline
          .replace(/(Pon|Uto|Sre|Čet|Pet|Sub|Ned),?\s*\d{1,2}\.\d{1,2}\.\d{4}\.?.*$/i, '')
          .replace(/Komentariši.*$/i, '')
          .trim()
      : null;

    const blocks = extractBlocksFromArticleHtml(article.content, JSDOM);
    result = {
      title: cleanDecodedText(article.title || doc.title || ''),
      byline: cleanByline || null,
      siteName: article.siteName ? cleanDecodedText(article.siteName) : currentUrl.hostname,
      publishedTime: article.publishedTime || null,
      leadImage,
      excerpt: article.excerpt ? cleanDecodedText(article.excerpt) : null,
      blocks,
      url: currentUrl.toString(),
      fallbackOnly: blocks.length === 0,
    };
  } catch {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawOgImage =
      extractMetaRegex(html, 'property', 'og:image') ||
      extractMetaRegex(html, 'name', 'twitter:image');
    const leadImage = sanitizeHttpImageUrl(rawOgImage, currentUrl.toString());
    const blocks = extractBlocksRegex(html);
    result = {
      title: titleMatch?.[1] ? cleanDecodedText(titleMatch[1]) : '',
      byline: null,
      siteName: currentUrl.hostname,
      publishedTime: null,
      leadImage,
      excerpt: null,
      blocks,
      url: currentUrl.toString(),
      fallbackOnly: blocks.length === 0,
    };
  }

  articleCache.set(readableUrl.toString(), {
    expiresAt: Date.now() + 15 * 60 * 1000,
    data: result,
  });

  return result;
}
