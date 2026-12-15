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

export type AiProviderId = 'anthropic' | 'nvidia' | 'gemini' | 'groq' | 'openrouter';
export type AiProviderSelection = 'auto' | AiProviderId;
export type AiAnalysisMode = 'category' | 'briefing';

export interface AiProviderStatus {
  id: AiProviderId;
  label: string;
  model: string;
  configured: boolean;
}

export interface AiProvidersResponse {
  defaultProvider: AiProviderSelection;
  providers: AiProviderStatus[];
}

export interface AiArticleInput {
  id: string;
  title: string;
  summary: string;
  category: Exclude<NewsCategory, 'SVE'>;
  sourceShortName: string;
  sourceName: string;
}

export interface AiTopicItem {
  title: string;
  overview: string;
  articleIds: string[];
}

export interface AiBriefingSection {
  category: Exclude<NewsCategory, 'SVE'>;
  headlineTopic: string;
  overview: string;
  articleIds: string[];
}

export interface AiCategoryAnalysisData {
  mode: 'category';
  summaryLead: string;
  topics: AiTopicItem[];
  conclusion: string;
}

export interface AiBriefingAnalysisData {
  mode: 'briefing';
  summaryLead: string;
  sections: AiBriefingSection[];
  conclusion: string;
}

export type AiAnalysisData = AiCategoryAnalysisData | AiBriefingAnalysisData;

export interface AiAnalyzeResponse {
  provider: AiProviderId;
  model: string;
  cached: boolean;
  generatedAt: string;
  analyzedCount: number;
  data: AiAnalysisData;
}
