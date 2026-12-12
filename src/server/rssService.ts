import crypto from 'node:crypto';
import Parser from 'rss-parser';
import {SOURCES_CATALOG} from '../shared/sources.ts';
import type {NewsApiResponse, NewsArticle, NewsCategory, NewsSource} from '../shared/types.ts';

interface RawRssItem {
  title?: string;
  link?: string;
  pubDate?: string;
  isoDate?: string;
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

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    });
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractImageFromItem(item: RawRssItem): string | null {
  if (item.enclosure?.url) {
    const url = sanitizeHttpUrl(item.enclosure.url);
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
      const valid = sanitizeHttpUrl(candidate);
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
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (match?.[1]) {
      const valid = sanitizeHttpUrl(match[1]);
      if (valid && !valid.includes('pixel') && !valid.includes('tracker')) {
        return valid;
      }
    }
  }

  return null;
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
        void refreshRawFeed(feedUrl);
      }
      return cached;
    }
  }

  return refreshRawFeed(feedUrl);
}

function refreshRawFeed(feedUrl: string): Promise<RawCacheEntry> {
  const existingPromise = inFlightFetches.get(feedUrl);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<RawCacheEntry> => {
    try {
      const response = await fetch(feedUrl, {
        signal: AbortSignal.timeout(2500),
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
): Promise<{articles: NewsArticle[]; failed: boolean}> {
  const rawEntry = await fetchRawFeedItems(feedUrl, forceRefresh);
  const titleRegex = titlePattern ? new RegExp(titlePattern, 'i') : null;
  const items = titleRegex
    ? rawEntry.items
        .filter((i) => i.title && titleRegex.test(stripHtmlTags(i.title)))
        .slice(0, 24)
    : rawEntry.items.slice(0, 18);

  const articles: NewsArticle[] = [];
  const isGoogleNewsFeed = feedUrl.includes('news.google.com/');
  for (const item of items) {
    const cleanLink = sanitizeHttpUrl(item.link);
    let cleanTitle = item.title ? stripHtmlTags(item.title) : '';
    if (!cleanLink || !cleanTitle) continue;

    if (isGoogleNewsFeed) {
      cleanTitle = cleanTitle.replace(/\s*-\s*Bloomberg Adria\s*$/i, '').trim();
    }

    const rawSummary = isGoogleNewsFeed
      ? ''
      : item.contentSnippet || item.summary || item.content || item.contentEncoded || '';
    const cleanSummary = stripHtmlTags(rawSummary).slice(0, 260);
    const publishedTimestamp = parsePublishedTimestamp(item);
    const imageUrl = extractImageFromItem(item);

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
      category,
      sourceId: source.id,
      sourceName: source.name,
      sourceShortName: source.shortName,
      popularityScore: 0,
    });
  }

  return {articles, failed: rawEntry.failed};
}

function computePopularityScores(articles: NewsArticle[]): NewsArticle[] {
  const now = Date.now();
  // Count keyword overlap across distinct sources to detect trending topics
  const tokenSourceMap = new Map<string, Set<string>>();

  const extractTokens = (title: string): string[] =>
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 5);

  for (const article of articles) {
    const tokens = extractTokens(article.title);
    for (const token of tokens) {
      let set = tokenSourceMap.get(token);
      if (!set) {
        set = new Set();
        tokenSourceMap.set(token, set);
      }
      set.add(article.sourceId);
    }
  }

  return articles.map((article) => {
    const ageHours = Math.max(0.1, (now - article.publishedTimestamp) / (1000 * 60 * 60));
    const recencyScore = 100 / Math.pow(ageHours + 1.5, 1.15);

    const tokens = extractTokens(article.title);
    let maxClusterSize = 1;
    for (const token of tokens) {
      const size = tokenSourceMap.get(token)?.size || 1;
      if (size > maxClusterSize) maxClusterSize = size;
    }

    const clusterBoost = Math.min(maxClusterSize - 1, 6) * 14;
    const imageBoost = article.imageUrl ? 10 : 0;

    return {
      ...article,
      popularityScore: Math.round((recencyScore + clusterBoost + imageBoost) * 10) / 10,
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
      if (options.category && options.category !== 'SVE' && feed.category !== options.category) {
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

  const results = await Promise.all(
    feedTasks.map((task) =>
      fetchSingleFeed(
        task.source,
        task.url,
        task.category,
        task.titlePattern,
        Boolean(options.forceRefresh),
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

  let merged = computePopularityScores(Array.from(dedupMap.values()));

  if (options.sort === 'popular') {
    merged.sort((a, b) => b.popularityScore - a.popularityScore);
  } else {
    merged.sort((a, b) => b.publishedTimestamp - a.publishedTimestamp);
  }

  const limit = Math.min(Math.max(options.limit || 450, 10), 700);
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
