import crypto from 'node:crypto';
import Parser from 'rss-parser';
import {GoogleDecoder} from 'google-news-url-decoder';
import {decodeHtmlEntities} from '../shared/htmlEntities.ts';
import {SOURCES_CATALOG} from '../shared/sources.ts';
import type {NewsApiResponse, NewsArticle, NewsCategory, NewsSource} from '../shared/types.ts';
import {classifyArticleCategory} from './classifier.ts';
import {isAllowedArticleUrl} from './readabilityService.ts';

interface RawRssItem {
  title?: string;
  link?: string;
  pubDate?: string;
  isoDate?: string;
  categories?: Array<string | {_?: string; $?: {term?: string}}>;
  contentSnippet?: string;
  content?: string;
  summary?: string;
  enclosure?: {url?: string; type?: string};
  mediaContent?:
    | {$?: {url?: string}; url?: string}
    | Array<{$?: {url?: string}; url?: string}>;
  mediaThumbnail?:
    | {$?: {url?: string}; url?: string}
    | Array<{$?: {url?: string}; url?: string}>;
  contentEncoded?: string;
}

interface RawCacheEntry {
  freshUntil: number;
  staleUntil: number;
  items: RawRssItem[];
  failed: boolean;
}

const FRESH_TTL_MS = 3 * 60 * 1000; // 3 minutes fresh
const STALE_TTL_MS = 30 * 60 * 1000; // 30 minutes stale-while-revalidate
const rawFeedCache = new Map<string, RawCacheEntry>();
const inFlightFetches = new Map<string, Promise<RawCacheEntry>>();
const articleImageCache = new Map<string, {expiresAt: number; imageUrl: string | null}>();
const inFlightArticleImages = new Map<string, Promise<string | null>>();
const googleNewsLinkCache = new Map<string, {expiresAt: number; decodedUrl: string | null}>();
const googleDecoder = new GoogleDecoder();
let activeArticleImageFetches = 0;
const ARTICLE_IMAGE_FETCH_LIMIT = 16;
const ARTICLE_IMAGE_QUEUE: Array<() => void> = [];
const SKIP_OG_IMAGE_HOSTS = new Set([
  'news.google.com',
  'politika.rs',
  'www.politika.rs',
  'pescanik.net',
  'www.pescanik.net',
  'istinomer.rs',
  'www.istinomer.rs',
]);

const parser = new Parser<Record<string, unknown>, RawRssItem>({
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractImageFromItem(item: RawRssItem, baseUrl?: string): string | null {
  const resolveHttpUrl = (raw?: string): string | null => {
    if (!raw) return null;
    try {
      const resolved = baseUrl ? new URL(raw.trim(), baseUrl) : new URL(raw.trim());
      if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
        return resolved.toString();
      }
    } catch {
      return null;
    }
    return null;
  };

  if (item.enclosure?.url) {
    const url = resolveHttpUrl(item.enclosure.url);
    if (url) return url;
  }

  const pickMediaUrl = (
    media?:
      | {$?: {url?: string}; url?: string}
      | Array<{$?: {url?: string}; url?: string}>,
  ): string | null => {
    if (!media) return null;
    const list = Array.isArray(media) ? media : [media];
    for (const entry of list) {
      const candidate = entry?.$?.url || entry?.url;
      const valid = resolveHttpUrl(candidate);
      if (valid) return valid;
    }
    return null;
  };

  const fromMediaContent = pickMediaUrl(item.mediaContent);
  if (fromMediaContent) return fromMediaContent;

  const fromMediaThumb = pickMediaUrl(item.mediaThumbnail);
  if (fromMediaThumb) return fromMediaThumb;

  const htmlBlobs = [item.contentEncoded, item.content, item.summary].filter(
    (v): v is string => typeof v === 'string' && v.length > 0,
  );

  for (const html of htmlBlobs) {
    const imgMatches = html.matchAll(/<(?:img|source)\b[^>]*>/gi);
    for (const match of imgMatches) {
      const tag = match[0];
      const attributes = [
        /\b(?:src|data-src|data-original|data-lazy-src)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1],
        /\bsrcset\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.split(',')[0]?.trim().split(/\s+/)[0],
      ];
      for (const candidate of attributes) {
        const valid = resolveHttpUrl(candidate);
        if (
          valid &&
          !valid.includes('pixel') &&
          !valid.includes('tracker') &&
          !valid.includes('1x1')
        ) {
          return valid;
        }
      }
    }
  }

  return null;
}

function extractArticleOgImage(html: string, baseUrl: string): string | null {
  const metaPatterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image|og:image:url|twitter:image|twitter:image:src)["'][^>]+content=["']([^"']+)["'][^>]*>/gi,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|og:image:url|twitter:image|twitter:image:src)["'][^>]*>/gi,
  ];

  for (const pattern of metaPatterns) {
    for (const match of html.matchAll(pattern)) {
      try {
        const resolved = new URL(decodeHtmlEntities(match[1].trim()), baseUrl);
        if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
          return resolved.toString();
        }
      } catch {
        // Try the next image candidate.
      }
    }
  }

  const imageSrcMatch = html.match(/<link[^>]+(?:rel=["']image_src["'])[^>]+href=["']([^"']+)["'][^>]*>/i)
    || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']image_src["'][^>]*>/i);
  if (imageSrcMatch?.[1]) {
    try {
      const resolved = new URL(decodeHtmlEntities(imageSrcMatch[1].trim()), baseUrl);
      if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
        return resolved.toString();
      }
    } catch {
      return null;
    }
  }

  return null;
}

function acquireArticleImageSlot(): Promise<void> {
  if (activeArticleImageFetches < ARTICLE_IMAGE_FETCH_LIMIT) {
    activeArticleImageFetches++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    ARTICLE_IMAGE_QUEUE.push(() => {
      activeArticleImageFetches++;
      resolve();
    });
  });
}

function releaseArticleImageSlot(): void {
  activeArticleImageFetches--;
  const next = ARTICLE_IMAGE_QUEUE.shift();
  if (next) next();
}

async function fetchArticleImageUrl(rawUrl: string): Promise<string | null> {
  const validUrl = isAllowedArticleUrl(rawUrl);
  if (!validUrl || SKIP_OG_IMAGE_HOSTS.has(validUrl.hostname.toLowerCase())) return null;

  const cacheKey = validUrl.toString();
  const cached = articleImageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.imageUrl;

  const inFlight = inFlightArticleImages.get(cacheKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<string | null> => {
    await acquireArticleImageSlot();
    try {
      let currentUrl = validUrl;
      let response: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const res = await fetch(currentUrl.toString(), {
          redirect: 'manual',
          signal: AbortSignal.timeout(2000),
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'sr-RS,sr;q=0.9,en;q=0.8',
          },
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get('location');
          if (!location) break;
          const nextUrl = isAllowedArticleUrl(new URL(location, currentUrl).toString());
          if (!nextUrl) break;
          currentUrl = nextUrl;
          continue;
        }

        response = res;
        break;
      }

      if (!response?.ok) return null;
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return null;
      }

      const html = (await response.text()).slice(0, 2_000_000);
      return extractArticleOgImage(html, currentUrl.toString());
    } catch {
      return null;
    } finally {
      releaseArticleImageSlot();
    }
  })();

  inFlightArticleImages.set(cacheKey, task);
  try {
    const imageUrl = await task;
    articleImageCache.set(cacheKey, {
      expiresAt: Date.now() + (imageUrl ? 30 : 5) * 60 * 1000,
      imageUrl,
    });
    return imageUrl;
  } finally {
    inFlightArticleImages.delete(cacheKey);
  }
}

async function resolveGoogleNewsLinks(rawLinks: string[]): Promise<Map<string, string>> {
  const uniqueLinks = Array.from(new Set(rawLinks));
  const resolved = new Map<string, string>();
  const uncachedLinks: string[] = [];

  for (const rawLink of uniqueLinks) {
    const cached = googleNewsLinkCache.get(rawLink);
    if (cached && cached.expiresAt > Date.now() && cached.decodedUrl) {
      resolved.set(rawLink, cached.decodedUrl);
    } else {
      uncachedLinks.push(rawLink);
    }
  }

  if (uncachedLinks.length > 0) {
    const batch = uncachedLinks.slice(0, 12);
    try {
      const results = await Promise.race([
        googleDecoder.decodeBatch(batch),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Google News decode timeout')), 2200),
        ),
      ]);
      results.forEach((result, index) => {
        if (!result.status || !result.decoded_url) return;
        const validUrl = isAllowedArticleUrl(result.decoded_url);
        if (!validUrl) return;
        const decodedUrl = validUrl.toString();
        const rawLink = batch[index];
        resolved.set(rawLink, decodedUrl);
        googleNewsLinkCache.set(rawLink, {
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          decodedUrl,
        });
      });
    } catch {
      // Keep the original Google News link when decoding times out or is unavailable.
    }
  }

  return resolved;
}

function parsePublishedTimestamp(item: RawRssItem): number {
  const dateStr = item.isoDate || item.pubDate;
  if (!dateStr) return Date.now();
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return Date.now();
  // Guard against future-dated RSS clock skew beyond 10 minutes
  const maxAllowed = Date.now() + 10 * 60 * 1000;
  return Math.min(parsed, maxAllowed);
}

async function fetchRawFeedItems(
  feedUrl: string,
  forceRefresh = false,
  timeoutMs = 4000,
): Promise<RawCacheEntry> {
  const now = Date.now();
  const cached = rawFeedCache.get(feedUrl);

  if (!forceRefresh && cached) {
    if (cached.freshUntil > now) {
      return cached;
    }
    if (cached.staleUntil > now) {
      // Stale-while-revalidate: return cached immediately, refresh quietly in background
      if (!inFlightFetches.has(feedUrl)) {
        void refreshRawFeed(feedUrl, timeoutMs);
      }
      return cached;
    }
  }

  return refreshRawFeed(feedUrl, timeoutMs);
}

function refreshRawFeed(feedUrl: string, timeoutMs = 4000): Promise<RawCacheEntry> {
  const existingPromise = inFlightFetches.get(feedUrl);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<RawCacheEntry> => {
    try {
      const response = await fetch(feedUrl, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
          Accept: 'application/rss+xml, application/xml, text/xml, */*',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const xml = await response.text();
      const parsed = await parser.parseString(xml);
      const entry: RawCacheEntry = {
        freshUntil: Date.now() + FRESH_TTL_MS,
        staleUntil: Date.now() + STALE_TTL_MS,
        items: parsed.items || [],
        failed: false,
      };
      rawFeedCache.set(feedUrl, entry);
      return entry;
    } catch {
      const prev = rawFeedCache.get(feedUrl);
      if (prev && prev.items.length > 0) {
        const extended: RawCacheEntry = {
          freshUntil: Date.now() + 60 * 1000,
          staleUntil: prev.staleUntil,
          items: prev.items,
          failed: true,
        };
        rawFeedCache.set(feedUrl, extended);
        return extended;
      }
      const emptyEntry: RawCacheEntry = {
        freshUntil: Date.now() + 60 * 1000,
        staleUntil: Date.now() + 2 * 60 * 1000,
        items: [],
        failed: true,
      };
      rawFeedCache.set(feedUrl, emptyEntry);
      return emptyEntry;
    } finally {
      inFlightFetches.delete(feedUrl);
    }
  })();

  inFlightFetches.set(feedUrl, task);
  return task;
}

async function fetchSingleFeed(
  source: NewsSource,
  feedUrl: string,
  category: Exclude<NewsCategory, 'SVE'>,
  titlePattern?: string,
  forceRefresh = false,
  timeoutMs = 4000,
): Promise<{articles: NewsArticle[]; failed: boolean}> {
  const rawEntry = await fetchRawFeedItems(feedUrl, forceRefresh, timeoutMs);
  const titleRegex = titlePattern ? new RegExp(titlePattern, 'i') : null;
  const items = titleRegex
    ? rawEntry.items
        .filter((i) => i.title && titleRegex.test(stripHtmlTags(i.title)))
        .slice(0, 24)
    : rawEntry.items.slice(0, category === 'KOLUMNE' ? 45 : 18);

  const articles: NewsArticle[] = [];
  const isGoogleNewsFeed = feedUrl.includes('news.google.com/');
  const googleNewsResolvedLinks = isGoogleNewsFeed
    ? await resolveGoogleNewsLinks(
        items
          .map((item) => sanitizeHttpUrl(item.link))
          .filter((link): link is string => Boolean(link)),
      )
    : new Map<string, string>();

  for (const item of items) {
    const rawLink = sanitizeHttpUrl(item.link);
    if (!rawLink) continue;
    const cleanLink = isGoogleNewsFeed
      ? googleNewsResolvedLinks.get(rawLink) || rawLink
      : rawLink;
    let cleanTitle = item.title ? stripHtmlTags(item.title) : '';
    if (!cleanLink || !cleanTitle) continue;

    if (isGoogleNewsFeed) {
      if (/\barchives?\b/i.test(cleanTitle)) continue;
      cleanTitle = cleanTitle
        .replace(/\s*-\s*(?:Bloomberg Adria|Netokracija(?:\.rs)?|BIRN)\s*$/i, '')
        .trim();
      if (!cleanTitle) continue;
    }

    const rawSummary = isGoogleNewsFeed
      ? ''
      : item.contentSnippet || item.summary || item.content || item.contentEncoded || '';
    const cleanSummary = stripHtmlTags(rawSummary).slice(0, 260);
    const publishedTimestamp = parsePublishedTimestamp(item);
    const imageUrl = isGoogleNewsFeed ? null : extractImageFromItem(item, cleanLink);
    const rssCategories = Array.isArray(item.categories)
      ? item.categories
          .map((cat) =>
            typeof cat === 'string' ? cat : cat?._ || cat?.$?.term || '',
          )
          .map((cat) => stripHtmlTags(cat))
          .filter(Boolean)
      : [];

    const classifiedCategory = classifyArticleCategory({
      sourceId: source.id,
      feedCategory: category,
      link: cleanLink,
      title: cleanTitle,
      summary: cleanSummary,
      rssCategories,
    });

    const id = crypto
      .createHash('sha1')
      .update(`${source.id}|${cleanLink}`)
      .digest('hex')
      .slice(0, 16);

    articles.push({
      id,
      title: cleanTitle,
      summary: cleanSummary,
      link: cleanLink,
      imageUrl,
      publishedAt: new Date(publishedTimestamp).toISOString(),
      publishedTimestamp,
      category: classifiedCategory,
      sourceId: source.id,
      sourceName: source.name,
      sourceShortName: source.shortName,
      popularityScore: 0,
    });
  }

  return {articles, failed: rawEntry.failed};
}

const SERBIAN_STOP_STEMS = new Set([
  'srbija', 'srbiji', 'srbije', 'srbiju', 'srpski', 'srpska', 'srpske', 'srpsko',
  'beogra', 'novog', 'novih', 'danas', 'sutra', 'sinoc', 'posle', 'nakon',
  'tokom', 'prema', 'izmedj', 'protiv', 'zbog', 'kako', 'zasto', 'kolik',
  'ovako', 'ovaj', 'ovog', 'ovoj', 'ovih', 'koji', 'koja', 'koje', 'kojih',
  'kojim', 'kojoj', 'svoje', 'svoju', 'svojim', 'svojih', 'njegov', 'njena',
  'njenog', 'jedan', 'jedna', 'jedno', 'jednog', 'vise', 'manje', 'velik',
  'velika', 'veliki', 'veliko', 'malo', 'nesto', 'nista', 'svako', 'svima',
  'mozda', 'treba', 'moze', 'mogu', 'imaju', 'nemaju', 'postao', 'postaj',
  'rekao', 'rekla', 'izjavi', 'poruci', 'otkrio', 'otkril', 'saopst', 'najnov',
  'uzivo', 'video', 'foto', 'vesti', 'vest', 'godin', 'mesec', 'nedelj',
  'dana', 'sati', 'ljudi', 'svetu', 'sveta', 'drzav', 'pitanj', 'odgovo',
  'slucaj', 'razlog', 'nacin', 'prvi', 'prva', 'prvo', 'drugi', 'druga',
  'drugo', 'svih', 'samo', 'tako', 'onda', 'kada', 'svega', 'svemu',
  'toga', 'tome', 'bilo', 'bila', 'bili', 'bude', 'budu', 'jeste',
  'nije', 'nisu', 'hoce', 'nece', 'pred', 'kroz', 'pored', 'ispod',
  'iznad', 'mora', 'moraju', 'dobio', 'dobila', 'ceka', 'cekaju', 'trazi',
  'traze', 'ponovo', 'upravo', 'uprkos', 'kakav', 'kakva', 'kakvo',
]);

function normalizeSerbianStem(word: string): string {
  const ascii = word
    .toLowerCase()
    .replace(/đ/g, 'dj')
    .replace(/ž/g, 'z')
    .replace(/č|ć/g, 'c')
    .replace(/š/g, 's');
  return ascii.length >= 7 ? ascii.slice(0, 6) : ascii;
}

function extractTopicStems(title: string): string[] {
  const rawWords = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  const unique = new Set<string>();
  for (const w of rawWords) {
    const stem = normalizeSerbianStem(w);
    if (stem.length >= 4 && !SERBIAN_STOP_STEMS.has(stem)) {
      unique.add(stem);
    }
  }
  return Array.from(unique);
}

function computePopularityScores(articles: NewsArticle[]): NewsArticle[] {
  const now = Date.now();
  const maxClusterAgeMs = 36 * 60 * 60 * 1000;
  const stemSourceMap = new Map<string, Set<string>>();

  for (const article of articles) {
    if (now - article.publishedTimestamp > maxClusterAgeMs) continue;
    const stems = extractTopicStems(article.title);
    for (const stem of stems) {
      let set = stemSourceMap.get(stem);
      if (!set) {
        set = new Set();
        stemSourceMap.set(stem, set);
      }
      set.add(article.sourceId);
    }
  }

  return articles.map((article) => {
    const ageHours = Math.max(0.1, (now - article.publishedTimestamp) / (1000 * 60 * 60));
    const recencyScore = 50 / Math.pow(ageHours + 2, 0.85);

    const stems = extractTopicStems(article.title);
    const counts = stems
      .map((stem) => stemSourceMap.get(stem)?.size || 1)
      .sort((a, b) => b - a);

    const c1 = counts[0] || 1;
    const c2 = counts[1] || 1;
    const c3 = counts[2] || 1;

    let clusterBoost = 0;
    if (c1 >= 2 && c2 >= 2) {
      clusterBoost = (c1 - 1) * 28 + (c2 - 1) * 22 + Math.max(0, c3 - 1) * 10;
    } else if (c1 >= 2) {
      clusterBoost = (c1 - 1) * 8;
    }

    const richnessBoost = (article.imageUrl ? 6 : 0) + (article.summary.length > 40 ? 4 : 0);

    return {
      ...article,
      popularityScore: Math.round((recencyScore + clusterBoost + richnessBoost) * 10) / 10,
    };
  });
}

export async function getAggregatedNews(options: {
  sourceIds?: string[];
  category?: NewsCategory;
  sort?: 'latest' | 'popular';
  limit?: number;
  forceRefresh?: boolean;
}): Promise<NewsApiResponse> {
  const startedAt = Date.now();
  const requestedIds =
    options.sourceIds && options.sourceIds.length > 0
      ? new Set(options.sourceIds)
      : null;

  const targetSources = SOURCES_CATALOG.filter((source) =>
    requestedIds ? requestedIds.has(source.id) : true,
  );

  const feedTasks: Array<{
    source: NewsSource;
    url: string;
    category: Exclude<NewsCategory, 'SVE'>;
    titlePattern?: string;
  }> = [];

  for (const source of targetSources) {
    for (const feed of source.feeds) {
      if (
        options.category &&
        options.category !== 'SVE' &&
        feed.category !== options.category &&
        feed.category !== 'VESTI' &&
        feed.category !== 'KOLUMNE'
      ) {
        continue;
      }
      feedTasks.push({
        source,
        url: feed.url,
        category: feed.category,
        titlePattern: feed.titlePattern,
      });
    }
  }

  // Ensure specialized columnists (feeds with titlePattern) win deduplication over general feeds
  feedTasks.sort((a, b) => Number(Boolean(b.titlePattern)) - Number(Boolean(a.titlePattern)));

  const isTargetedFetch = Boolean(
    options.sourceIds && options.sourceIds.length > 0 && options.sourceIds.length <= 4,
  );
  const timeoutMs = isTargetedFetch ? 5000 : 3800;

  const results = await Promise.all(
    feedTasks.map((task) =>
      fetchSingleFeed(
        task.source,
        task.url,
        task.category,
        task.titlePattern,
        Boolean(options.forceRefresh),
        timeoutMs,
      ),
    ),
  );

  const dedupMap = new Map<string, NewsArticle>();
  const failedSet = new Set<string>();

  results.forEach((result, idx) => {
    if (result.failed) {
      failedSet.add(feedTasks[idx].source.shortName);
    }
    for (const article of result.articles) {
      if (!dedupMap.has(article.link)) {
        dedupMap.set(article.link, article);
      }
    }
  });

  let merged = Array.from(dedupMap.values());
  if (options.category && options.category !== 'SVE') {
    merged = merged.filter((article) => article.category === options.category);
  }

  // Enrich missing images for the newest articles only within a strict total latency budget
  const remainingBudgetMs = 5800 - (Date.now() - startedAt);
  if (remainingBudgetMs > 600) {
    const missingImageArticles = merged
      .filter((article) => {
        if (article.imageUrl) return false;
        try {
          const host = new URL(article.link).hostname.toLowerCase();
          return !SKIP_OG_IMAGE_HOSTS.has(host);
        } catch {
          return false;
        }
      })
      .sort((a, b) => b.publishedTimestamp - a.publishedTimestamp)
      .slice(0, 28);

    if (missingImageArticles.length > 0) {
      const imageById = new Map<string, string>();
      await Promise.race([
        Promise.all(
          missingImageArticles.map(async (article) => {
            const imageUrl = await fetchArticleImageUrl(article.link);
            if (imageUrl) {
              imageById.set(article.id, imageUrl);
            }
          }),
        ),
        new Promise<void>((resolve) => setTimeout(resolve, remainingBudgetMs)),
      ]);
      if (imageById.size > 0) {
        merged = merged.map((article) =>
          article.imageUrl ? article : {...article, imageUrl: imageById.get(article.id) || null},
        );
      }
    }
  }

  merged = computePopularityScores(merged);

  if (options.sort === 'popular') {
    merged.sort((a, b) => b.popularityScore - a.popularityScore);
  } else {
    merged.sort((a, b) => b.publishedTimestamp - a.publishedTimestamp);
  }

  const limit = Math.min(Math.max(options.limit || 900, 10), 1200);
  merged = merged.slice(0, limit);

  return {
    articles: merged,
    fetchedAt: new Date().toISOString(),
    activeSourceCount: targetSources.length,
    failedSources: Array.from(failedSet),
  };
}

export function warmAllFeeds(): void {
  const uniqueUrls = new Set<string>();
  for (const source of SOURCES_CATALOG) {
    for (const feed of source.feeds) {
      uniqueUrls.add(feed.url);
    }
  }
  void Promise.allSettled(Array.from(uniqueUrls).map((url) => fetchRawFeedItems(url, false)));
}
