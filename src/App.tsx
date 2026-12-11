import {
  Bookmark,
  Flame,
  LayoutGrid,
  Newspaper,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {CatalogView} from './components/CatalogView';
import {FavoritesView} from './components/FavoritesView';
import {NewsCard} from './components/NewsCard';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ReaderModal} from './components/ReaderModal';
import {useLocalStorage} from './hooks/useLocalStorage';
import {DEFAULT_FAVORITE_SOURCE_IDS, NEWS_CATEGORIES, SOURCES_CATALOG} from './shared/sources';
import type {
  NewsApiResponse,
  NewsArticle,
  NewsCategory,
  ParsedArticleResponse,
} from './shared/types';

type ActiveTab = 'najnovije' | 'najcitanije' | 'odabrane' | 'lista';
type FeedScope = 'favorites' | 'all' | 'saved';

interface SavedArticleEntry {
  article: NewsArticle;
  parsed?: ParsedArticleResponse | null;
  savedAt: number;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('najnovije');
  const [category, setCategory] = useState<NewsCategory>('SVE');
  const [feedScope, setFeedScope] = useState<FeedScope>('favorites');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [favoriteIds, setFavoriteIds] = useLocalStorage<string[]>(
    'novine_srb_favorites_v1',
    DEFAULT_FAVORITE_SOURCE_IDS,
  );
  const [savedEntries, setSavedEntries] = useLocalStorage<SavedArticleEntry[]>(
    'novine_srb_saved_v1',
    [],
  );
  const [cachedFeed, setCachedFeed] = useLocalStorage<NewsArticle[]>(
    'novine_srb_cached_feed_v1',
    [],
  );

  const [articles, setArticles] = useState<NewsArticle[]>(cachedFeed);
  const [loading, setLoading] = useState<boolean>(cachedFeed.length === 0);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeReaderArticle, setActiveReaderArticle] = useState<NewsArticle | null>(null);

  useEffect(() => {
    try {
      const migrated = window.localStorage.getItem('novine_srb_basara_v1');
      if (!migrated) {
        window.localStorage.setItem('novine_srb_basara_v1', '1');
        setFavoriteIds((prev) => (prev.includes('kurir-basara') ? prev : ['kurir-basara', ...prev]));
      }
    } catch {
      // Ignore storage errors
    }
  }, [setFavoriteIds]);

  const isFeedTab = activeTab === 'najnovije' || activeTab === 'najcitanije';
  const sortMode = activeTab === 'najcitanije' ? 'popular' : 'latest';

  const sourceById = useMemo(
    () => new Map(SOURCES_CATALOG.map((s) => [s.id, s])),
    [],
  );

  const savedMap = useMemo(
    () => new Map(savedEntries.map((entry) => [entry.article.id, entry])),
    [savedEntries],
  );

  const fetchNews = useCallback(
    async (isManualRefresh = false) => {
      if (feedScope === 'saved' && !selectedSourceId) {
        setLoading(false);
        return;
      }

      if (isManualRefresh) {
        setRefreshing(true);
      } else if (articles.length === 0) {
        setLoading(true);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams();
        params.set('category', category);
        params.set('sort', sortMode);
        params.set('limit', '90');

        if (selectedSourceId) {
          params.set('sources', selectedSourceId);
        } else if (feedScope === 'favorites' && favoriteIds.length > 0) {
          params.set('sources', favoriteIds.join(','));
        }

        const res = await fetch(`/api/news?${params.toString()}`);
        if (!res.ok) {
          throw new Error('Greška pri učitavanju vesti');
        }
        const data = (await res.json()) as NewsApiResponse;
        setArticles(data.articles);
        if (!selectedSourceId && category === 'SVE' && data.articles.length > 0) {
          setCachedFeed(data.articles.slice(0, 60));
        }
      } catch {
        if (articles.length === 0 && cachedFeed.length > 0) {
          setArticles(cachedFeed);
        } else if (articles.length === 0) {
          setErrorMsg('Nije moguće preuzeti vesti. Proveri internet konekciju i pokušaj ponovo.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      articles.length,
      cachedFeed,
      category,
      favoriteIds,
      feedScope,
      selectedSourceId,
      setCachedFeed,
      sortMode,
    ],
  );

  useEffect(() => {
    if (isFeedTab) {
      fetchNews(false);
    }
  }, [isFeedTab, category, sortMode, feedScope, selectedSourceId, favoriteIds, fetchNews]);

  const handleToggleFavorite = (sourceId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(sourceId) ? prev.filter((id) => id !== sourceId) : [...prev, sourceId],
    );
  };

  const handleToggleSaveArticle = (
    article: NewsArticle,
    parsed?: ParsedArticleResponse | null,
  ) => {
    setSavedEntries((prev) => {
      const exists = prev.some((e) => e.article.id === article.id);
      if (exists) {
        if (parsed && parsed.blocks.length > 0) {
          // Update cached parsed blocks if already saved
          return prev.map((e) =>
            e.article.id === article.id ? {...e, parsed} : e,
          );
        }
        return prev.filter((e) => e.article.id !== article.id);
      }
      return [{article, parsed: parsed ?? null, savedAt: Date.now()}, ...prev];
    });
  };

  const handleSelectSourceFromDirectory = (sourceId: string) => {
    setSelectedSourceId(sourceId);
    setCategory('SVE');
    setFeedScope('all');
    setActiveTab('najnovije');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const displayedArticles = useMemo(() => {
    let base: NewsArticle[] =
      feedScope === 'saved' && !selectedSourceId
        ? savedEntries.map((e) => e.article)
        : articles;

    if (feedScope === 'saved' && category !== 'SVE') {
      base = base.filter((a) => a.category === category);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.summary.toLowerCase().includes(q) ||
          a.sourceName.toLowerCase().includes(q) ||
          a.sourceShortName.toLowerCase().includes(q),
      );
    }

    return base;
  }, [articles, category, feedScope, savedEntries, searchQuery, selectedSourceId]);

  const activeSourceMeta = selectedSourceId ? sourceById.get(selectedSourceId) : null;

  const navItems: Array<{id: ActiveTab; label: string; icon: typeof Newspaper}> = [
    {id: 'najnovije', label: 'Najnovije', icon: Newspaper},
    {id: 'najcitanije', label: 'Najčitanije', icon: Flame},
    {id: 'odabrane', label: 'Odabrane', icon: Star},
    {id: 'lista', label: 'Lista', icon: LayoutGrid},
  ];

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      {/* Sticky Top App Bar: 56px height, clean 3-zone contract */}
      <header className="sticky top-0 z-30 h-14 bg-black/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setSelectedSourceId(null);
              setActiveTab('najnovije');
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
            className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <span>Serbian</span>
            <span className="text-[#FF7A00]">News</span>
          </button>

          <nav
            aria-label="Glavna navigacija"
            className="hidden lg:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    window.scrollTo({top: 0, behavior: 'smooth'});
                  }}
                  className={`relative h-14 flex items-center whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#FF7A00]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => fetchNews(true)}
              disabled={refreshing}
              aria-label="Osveži vesti"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-[#161616] border border-white/10 text-neutral-200 hover:text-white hover:border-white/25 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#FF7A00]' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-24 lg:pb-12">
        {isFeedTab && (
          <div className="space-y-5">
            {/* Category Tab Strip */}
            <div className="border-b border-white/[0.08] -mx-4 px-4 sm:mx-0 sm:px-0">
              <div
                className="flex items-center gap-5 overflow-x-auto no-scrollbar"
                role="tablist"
                aria-label="Kategorije vesti"
              >
                {NEWS_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategory(cat.id)}
                      className={`relative min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold tracking-wide whitespace-nowrap shrink-0 transition-colors ${
                        active ? 'text-[#FF7A00]' : 'text-neutral-400 hover:text-neutral-200'
                      }`}
                    >
                      {cat.label}
                      {active && (
                        <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#FF7A00]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feed Scope & Search Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {activeSourceMeta ? (
                  <div className="inline-flex items-center gap-2 rounded-xl bg-[#161616] border border-[#FF7A00]/40 px-3 py-1.5 min-h-[40px]">
                    <span className="text-xs font-semibold text-[#FF7A00]">
                      {activeSourceMeta.shortName}
                    </span>
                    <span className="text-xs text-neutral-200">{activeSourceMeta.name}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSourceId(null)}
                      aria-label="Ukloni filter portala"
                      className="ml-1 text-neutral-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="inline-flex items-center p-1 rounded-xl bg-[#161616] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setFeedScope('favorites')}
                      className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        feedScope === 'favorites'
                          ? 'bg-[#FF7A00] text-black font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Odabrane ({favoriteIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedScope('all')}
                      className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        feedScope === 'all'
                          ? 'bg-[#FF7A00] text-black font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Svi portali ({SOURCES_CATALOG.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedScope('saved')}
                      className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                        feedScope === 'saved'
                          ? 'bg-[#FF7A00] text-black font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      Sačuvano ({savedEntries.length})
                    </button>
                  </div>
                )}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Pretraži naslove..."
                  aria-label="Pretraži vesti"
                  className="w-full h-10 pl-10 pr-9 rounded-xl bg-[#161616] border border-white/[0.08] text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Obriši pretragu"
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-neutral-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Feed Content */}
            {loading ? (
              <div className="space-y-5" aria-busy="true">
                <div className="h-64 sm:h-80 rounded-2xl bg-[#161616] animate-pulse" />
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {Array.from({length: 6}).map((_, i) => (
                    <div key={i} className="h-72 rounded-2xl bg-[#161616] animate-pulse" />
                  ))}
                </div>
              </div>
            ) : errorMsg && displayedArticles.length === 0 ? (
              <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-8 text-center">
                <p className="text-sm text-neutral-300">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => fetchNews(true)}
                  className="mt-4 inline-flex items-center justify-center h-10 px-5 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold hover:bg-[#ff8c1a]"
                >
                  Pokušaj ponovo
                </button>
              </div>
            ) : displayedArticles.length === 0 ? (
              <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-8 text-center">
                <p className="font-display text-lg font-semibold text-white">
                  {feedScope === 'saved'
                    ? 'Nema sačuvanih vesti'
                    : 'Nema vesti za izabrani filter'}
                </p>
                <p className="mt-1.5 text-sm text-neutral-400">
                  {feedScope === 'saved'
                    ? 'Dodirni ikonicu obeleživača na bilo kojoj vesti da je sačuvaš za offline čitanje.'
                    : 'Promeni kategoriju, pretragu ili uključi sve portale.'}
                </p>
                {feedScope === 'favorites' && (
                  <button
                    type="button"
                    onClick={() => setFeedScope('all')}
                    className="mt-4 inline-flex items-center justify-center h-10 px-5 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold"
                  >
                    Prikaži sve portale
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {/* Featured Lead Card */}
                <NewsCard
                  article={displayedArticles[0]}
                  onOpen={setActiveReaderArticle}
                  isSaved={savedMap.has(displayedArticles[0].id)}
                  onToggleSave={(art) => handleToggleSaveArticle(art)}
                  featured
                  rank={activeTab === 'najcitanije' ? 1 : undefined}
                />

                {/* Grid of Remaining Articles */}
                {displayedArticles.length > 1 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {displayedArticles.slice(1).map((article, idx) => (
                      <NewsCard
                        key={article.id}
                        article={article}
                        onOpen={setActiveReaderArticle}
                        isSaved={savedMap.has(article.id)}
                        onToggleSave={(art) => handleToggleSaveArticle(art)}
                        rank={activeTab === 'najcitanije' ? idx + 2 : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'odabrane' && (
          <FavoritesView
            favoriteIds={favoriteIds}
            onReorder={setFavoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onSelectSource={handleSelectSourceFromDirectory}
            onResetDefaults={() => setFavoriteIds(DEFAULT_FAVORITE_SOURCE_IDS)}
            onGoToCatalog={() => setActiveTab('lista')}
          />
        )}

        {activeTab === 'lista' && (
          <CatalogView
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onSelectSource={handleSelectSourceFromDirectory}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (hidden on lg+) */}
      <nav
        aria-label="Mobilna navigacija"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-black/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-[60px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  window.scrollTo({top: 0, behavior: 'smooth'});
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#FF7A00]' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <ReaderModal
        article={activeReaderArticle}
        onClose={() => setActiveReaderArticle(null)}
        isSaved={activeReaderArticle ? savedMap.has(activeReaderArticle.id) : false}
        onToggleSave={handleToggleSaveArticle}
        savedContent={
          activeReaderArticle ? savedMap.get(activeReaderArticle.id)?.parsed : null
        }
      />

      <OfflineIndicator />
    </div>
  );
}
