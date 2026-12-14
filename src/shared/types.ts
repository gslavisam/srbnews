export type NewsCategory =
  | 'SVE'
  | 'VESTI'
  | 'KOLUMNE'
  | 'SPORT'
  | 'BIZNIS'
  | 'TEHNOLOGIJA'
  | 'KULTURA'
  | 'ZABAVA';

export type SourceGroup =
  | 'Dnevne / Portali'
  | 'Istraživački & Region'
  | 'Sportski'
  | 'Ekonomski'
  | 'Tehnologija'
  | 'Kultura & Magazin';

export interface NewsSource {
  id: string;
  name: string;
  shortName: string;
  group: SourceGroup;
  websiteUrl: string;
  allowedDomains: string[];
  accentColor: string;
  feeds: Array<{
    url: string;
    category: Exclude<NewsCategory, 'SVE'>;
    titlePattern?: string;
  }>;
  description: string;
  isCustom?: boolean;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  link: string;
  imageUrl: string | null;
  publishedAt: string;
  publishedTimestamp: number;
  category: Exclude<NewsCategory, 'SVE'>;
  sourceId: string;
  sourceName: string;
  sourceShortName: string;
  popularityScore: number;
}

export interface ReaderBlock {
  type: 'p' | 'h2' | 'h3' | 'blockquote' | 'li';
  text: string;
}

export interface ParsedArticleResponse {
  title: string;
  byline: string | null;
  siteName: string | null;
  publishedTime: string | null;
  leadImage: string | null;
  excerpt: string | null;
  blocks: ReaderBlock[];
  url: string;
  fallbackOnly: boolean;
}

export type SourceHealthStatus = 'ok' | 'empty' | 'error';

export interface SourceHealthEntry {
  status: SourceHealthStatus;
  articleCount: number;
}

export interface NewsApiResponse {
  articles: NewsArticle[];
  fetchedAt: string;
  activeSourceCount: number;
  failedSources: string[];
  sourceStatus?: Record<string, SourceHealthEntry>;
}
