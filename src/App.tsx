import {
  ArrowDown,
  Bookmark,
  Flame,
  LayoutGrid,
  Newspaper,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnalysisModal} from './components/AnalysisModal';
import {CatalogView} from './components/CatalogView';
import {FavoritesView} from './components/FavoritesView';
import {NewsCard} from './components/NewsCard';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {ReaderModal} from './components/ReaderModal';
import {type ReadFilterMode, SettingsModal} from './components/SettingsModal';
import {SourcePicker} from './components/SourcePicker';
import {useLocalStorage} from './hooks/useLocalStorage';
import {convertSerbianScript, type SerbianScriptMode} from './shared/serbianScript';
import {DEFAULT_FAVORITE_SOURCE_IDS, NEWS_CATEGORIES, SOURCES_CATALOG} from './shared/sources';
import type {
  NewsApiResponse,
  NewsArticle,
  NewsCategory,
  NewsSource,
  ParsedArticleResponse,
  SourceHealthEntry,
} from './shared/types';
import {clusterSimilarStories} from './utils/clustering';

type ActiveTab = 'najnovije' | 'najcitanije' | 'odabrane' | 'lista';
type FeedScope = 'favorites' | 'all' | 'saved';

interface SavedArticleEntry {
  article: NewsArticle;
  parsed?: ParsedArticleResponse | null;
  savedAt: number;
}

interface CachedFeedStore {
  articles: NewsArticle[];
  fetchedAt: number;
}

const CLIENT_STALE_MS = 2 * 60 * 1000;
const INITIAL_VISIBLE_COUNT = 19;
const MAX_READ_HISTORY = 400;
const PULL_REFRESH_THRESHOLD = 52;

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('najnovije');
  const [category, setCategory] = useState<NewsCategory>('SVE');
  const [feedScope, setFeedScope] = useState<FeedScope>('favorites');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_VISIBLE_COUNT);

  const [rawFavoriteIds, setFavoriteIds] = useLocalStorage<string[]>(
    'novine_srb_favorites_v1',
    DEFAULT_FAVORITE_SOURCE_IDS,
  );
  const [rawSavedEntries, setSavedEntries] = useLocalStorage<SavedArticleEntry[]>(
    'novine_srb_saved_v1',
    [],
  );
  const [rawReadIds, setReadIds] = useLocalStorage<string[]>(
    'novine_srb_read_v1',
    [],
  );
  const [rawScriptMode, setScriptMode] = useLocalStorage<SerbianScriptMode>(
    'novine_srb_script_v1',
    'original',
  );
  const [rawReadFilter, setReadFilter] = useLocalStorage<ReadFilterMode>(
    'novine_srb_read_filter_v1',
    'all',
  );
  const [rawClusterSimilar, setClusterSimilar] = useLocalStorage<boolean>(
    'novine_srb_cluster_v1',
    true,
  );
  const [rawReaderFontStep, setReaderFontStep] = useLocalStorage<number>(
    'novine_srb_reader_font_step',
    1,
  );
  const [rawCustomSources, setCustomSources] = useLocalStorage<NewsSource[]>(
    'novine_srb_custom_sources_v1',
    [],
  );
  const [cachedStore, setCachedStore] = useLocalStorage<CachedFeedStore>(
    'novine_srb_feed_store_v5',
    {articles: [], fetchedAt: 0},
  );

  const scriptMode: SerbianScriptMode =
    rawScriptMode === 'latin' || rawScriptMode === 'cyrillic' ? rawScriptMode : 'original';
  const readFilter: ReadFilterMode =
    rawReadFilter === 'unread' || rawReadFilter === 'read' ? rawReadFilter : 'all';
  const clusterSimilar = rawClusterSimilar !== false;
  const readerFontStep = typeof rawReaderFontStep === 'number' ? rawReaderFontStep : 1;

  const customSources = useMemo(
    () =>
      Array.isArray(rawCustomSources)
        ? rawCustomSources.filter(
            (s): s is NewsSource =>
              Boolean(s && typeof s === 'object' && typeof s.id === 'string' && Array.isArray(s.feeds) && s.feeds.length > 0),
          )
        : [],
    [rawCustomSources],
  );

  const allCatalogSources = useMemo(
    () => [...SOURCES_CATALOG, ...customSources],
    [customSources],
  );

  const favoriteIds = useMemo(
    () => (Array.isArray(rawFavoriteIds) ? rawFavoriteIds.filter((id) => typeof id === 'string') : DEFAULT_FAVORITE_SOURCE_IDS),
    [rawFavoriteIds],
  );
  const readIds = useMemo(
    () => (Array.isArray(rawReadIds) ? rawReadIds.filter((id) => typeof id === 'string') : []),
    [rawReadIds],
  );
  const readIdSet = useMemo(() => new Set(readIds), [readIds]);
  const savedEntries = useMemo(
    () =>
      Array.isArray(rawSavedEntries)
        ? rawSavedEntries.filter(
            (e): e is SavedArticleEntry =>
              Boolean(e && typeof e === 'object' && e.article && typeof e.article.id === 'string'),
          )
        : [],
    [rawSavedEntries],
  );

  const initialCachedArticles = useMemo(
    () =>
      Array.isArray(cachedStore?.articles)
        ? cachedStore.articles.filter(
            (a): a is NewsArticle => Boolean(a && typeof a === 'object' && typeof a.id === 'string'),
          )
        : [],
    [cachedStore],
  );

  const [allArticles, setAllArticles] = useState<NewsArticle[]>(initialCachedArticles);
  const [sourceStatus, setSourceStatus] = useState<Record<string, SourceHealthEntry>>({});
  const [loading, setLoading] = useState<boolean>(initialCachedArticles.length === 0);
  const [loadingSourceId, setLoadingSourceId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [pullDistance, setPullDistance] = useState<number>(0);
  const [pullRefreshing, setPullRefreshing] = useState<boolean>(false);
  const [categorySwipeX, setCategorySwipeX] = useState<number>(0);
  const [showFloatingPicker, setShowFloatingPicker] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeReaderArticle, setActiveReaderArticle] = useState<NewsArticle | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const sourceToolbarRef = useRef<HTMLDivElement | null>(null);
  const categoryTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const pullDistanceRef = useRef<number>(0);
  const categorySwipeXRef = useRef<number>(0);
  const refreshingRef = useRef<boolean>(false);
  const activeReaderRef = useRef<NewsArticle | null>(null);
  const settingsOpenRef = useRef<boolean>(false);
  const analysisOpenRef = useRef<boolean>(false);
  const categoryRef = useRef<NewsCategory>(category);
  const attemptedSourceFetchRef = useRef<Set<string>>(new Set());

  refreshingRef.current = refreshing;
  activeReaderRef.current = activeReaderArticle;
  settingsOpenRef.current = settingsOpen;
  analysisOpenRef.current = analysisOpen;
  categoryRef.current = category;

  useEffect(() => {
    try {
      const migrated = window.localStorage.getItem('novine_srb_basara_v1');
      if (!migrated) {
        window.localStorage.setItem('novine_srb_basara_v1', '1');
        setFavoriteIds((prev) => {
          const safePrev = Array.isArray(prev) ? prev : DEFAULT_FAVORITE_SOURCE_IDS;
          return safePrev.includes('kurir-basara') ? safePrev : ['kurir-basara', ...safePrev];
        });
      }
    } catch {
      // Ignore storage errors
    }
  }, [setFavoriteIds]);

  const isFeedTab = activeTab === 'najnovije' || activeTab === 'najcitanije';
  const sortMode = activeTab === 'najcitanije' ? 'popular' : 'latest';

  const sourceById = useMemo(
    () => new Map(allCatalogSources.map((s) => [s.id, s])),
    [allCatalogSources],
  );

  const savedMap = useMemo(
    () => new Map(savedEntries.map((entry) => [entry.article.id, entry])),
    [savedEntries],
  );

  const fetchCustomSources = useCallback(
    async (sourcesToFetch: NewsSource[], forceRefresh = false) => {
      if (sourcesToFetch.length === 0) return {articles: [] as NewsArticle[], status: {} as Record<string, SourceHealthEntry>};
      try {
        const res = await fetch('/api/custom-feeds', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            refresh: forceRefresh,
            sources: sourcesToFetch.map((s) => ({
              id: s.id,
              name: s.name,
              shortName: s.shortName,
              feedUrl: s.feeds[0]?.url || '',
              category: s.feeds[0]?.category || 'VESTI',
            })),
          }),
        });
        if (!res.ok) return {articles: [] as NewsArticle[], status: {} as Record<string, SourceHealthEntry>};
        const data = (await res.json()) as {
          articles?: NewsArticle[];
          sourceStatus?: Record<string, SourceHealthEntry>;
        };
        return {
          articles: Array.isArray(data.articles) ? data.articles : [],
          status: data.sourceStatus || {},
        };
      } catch {
        return {articles: [] as NewsArticle[], status: {} as Record<string, SourceHealthEntry>};
      }
    },
    [],
  );

  const fetchNews = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
        attemptedSourceFetchRef.current.clear();
      } else if (allArticles.length === 0) {
        setLoading(true);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams();
        params.set('limit', '2000');
        if (isManualRefresh) {
          params.set('refresh', '1');
        }

        const [newsRes, customData] = await Promise.all([
          fetch(`/api/news?${params.toString()}`),
          fetchCustomSources(customSources, isManualRefresh),
        ]);

        if (!newsRes.ok) {
          throw new Error('Greška pri učitavanju vesti');
        }
        const contentType = newsRes.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Neispravan odgovor servera');
        }
        const data = (await newsRes.json()) as NewsApiResponse;
        if (!Array.isArray(data.articles)) {
          throw new Error('Neispravan format vesti');
        }

        const mergedStatus: Record<string, SourceHealthEntry> = {
          ...(data.sourceStatus || {}),
          ...customData.status,
        };
        setSourceStatus(mergedStatus);

        const seenIds = new Set<string>();
        const combined: NewsArticle[] = [];
        for (const item of [...customData.articles, ...data.articles]) {
          if (seenIds.has(item.id)) continue;
          seenIds.add(item.id);
          combined.push(item);
        }

        if (combined.length > 0) {
          setAllArticles(combined);
          setCachedStore({
            articles: combined,
            fetchedAt: Date.now(),
          });
        } else if (allArticles.length === 0) {
          setErrorMsg('Vesti trenutno nisu dostupne. Pokušaj osvežavanje za trenutak.');
        }
      } catch {
        if (allArticles.length === 0) {
          setErrorMsg('Nije moguće preuzeti vesti. Proveri internet konekciju i pokušaj ponovo.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
        setPullRefreshing(false);
      }
    },
    [allArticles.length, customSources, fetchCustomSources, setCachedStore],
  );

  const fetchNewsRef = useRef(fetchNews);
  fetchNewsRef.current = fetchNews;

  useEffect(() => {
    const isStale = Date.now() - cachedStore.fetchedAt > CLIENT_STALE_MS;
    if (allArticles.length === 0 || isStale) {
      void fetchNews(false);
    } else if (customSources.length > 0) {
      // Ensure custom domains are registered server-side even if cached feed is fresh
      void fetchCustomSources(customSources, false);
    }
    // Run once on initial mount (SWR background refresh if stale)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT);
  }, [activeTab, category, feedScope, readFilter, selectedSourceId, searchQuery]);

  useEffect(() => {
    const activeTabBtn = categoryTabRefs.current[category];
    if (activeTabBtn && typeof activeTabBtn.scrollIntoView === 'function') {
      activeTabBtn.scrollIntoView({behavior: 'smooth', inline: 'center', block: 'nearest'});
    }
  }, [category]);

  useEffect(() => {
    const toolbarEl = sourceToolbarRef.current;
    if (!isFeedTab || !toolbarEl || typeof IntersectionObserver === 'undefined') {
      setShowFloatingPicker(false);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowFloatingPicker(!entry.isIntersecting && window.scrollY > 80);
      },
      {threshold: 0, rootMargin: '-56px 0px 0px 0px'},
    );

    observer.observe(toolbarEl);
    return () => observer.disconnect();
  }, [isFeedTab]);

  useEffect(() => {
    const el = feedContainerRef.current;
    if (!isFeedTab || !el) {
      pullDistanceRef.current = 0;
      categorySwipeXRef.current = 0;
      setPullDistance(0);
      setCategorySwipeX(0);
      return;
    }

    let touchStart: {
      x: number;
      y: number;
      lastDx: number;
      time: number;
      startedAtTop: boolean;
      mode: 'undecided' | 'pull' | 'swipe-x' | 'scroll';
    } | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (
        activeReaderRef.current ||
        settingsOpenRef.current ||
        analysisOpenRef.current ||
        e.touches.length !== 1
      ) {
        touchStart = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-no-swipe="true"]')) {
        touchStart = null;
        return;
      }
      const t = e.touches[0];
      touchStart = {
        x: t.clientX,
        y: t.clientY,
        lastDx: 0,
        time: Date.now(),
        startedAtTop: window.scrollY <= 2,
        mode: 'undecided',
      };
      pullDistanceRef.current = 0;
      categorySwipeXRef.current = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (
        !touchStart ||
        activeReaderRef.current ||
        settingsOpenRef.current ||
        analysisOpenRef.current ||
        e.touches.length !== 1
      ) {
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - touchStart.x;
      const dy = t.clientY - touchStart.y;
      touchStart.lastDx = dx;

      if (touchStart.mode === 'undecided') {
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        if (absDx < 8 && absDy < 8) {
          return;
        }
        if (absDx >= 8 && absDx >= absDy * 0.85) {
          touchStart.mode = 'swipe-x';
        } else if (
          touchStart.startedAtTop &&
          !refreshingRef.current &&
          window.scrollY <= 2 &&
          dy >= 10 &&
          dy > absDx * 1.25
        ) {
          touchStart.mode = 'pull';
        } else if (absDy >= 12 && absDy > absDx * 1.25) {
          touchStart.mode = 'scroll';
          return;
        } else {
          return;
        }
      }

      if (touchStart.mode === 'scroll') return;

      if (touchStart.mode === 'pull') {
        if (e.cancelable) {
          e.preventDefault();
        }
        const dampened = Math.max(0, Math.min(84, (dy - 10) * 0.55));
        pullDistanceRef.current = dampened;
        setPullDistance(dampened);
        return;
      }

      if (touchStart.mode === 'swipe-x') {
        if (e.cancelable) {
          e.preventDefault();
        }
        const curIdx = NEWS_CATEGORIES.findIndex((c) => c.id === categoryRef.current);
        const atStartEdge = dx > 0 && curIdx <= 0;
        const atEndEdge = dx < 0 && curIdx >= NEWS_CATEGORIES.length - 1;
        const factor = atStartEdge || atEndEdge ? 0.14 : 0.35;
        const clamped = Math.max(-54, Math.min(54, dx * factor));
        categorySwipeXRef.current = clamped;
        setCategorySwipeX(clamped);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchStart) return;
      const endedMode = touchStart.mode;
      const startX = touchStart.x;
      const lastDx = touchStart.lastDx;
      const startTime = touchStart.time;
      touchStart = null;

      if (endedMode === 'pull') {
        const shouldRefresh = pullDistanceRef.current >= PULL_REFRESH_THRESHOLD;
        pullDistanceRef.current = 0;
        setPullDistance(0);
        if (shouldRefresh && !refreshingRef.current) {
          setPullRefreshing(true);
          void fetchNewsRef.current(true);
        }
        return;
      }

      if (endedMode === 'swipe-x') {
        const endTouch = e.changedTouches?.[0];
        const rawDx = endTouch ? endTouch.clientX - startX : lastDx;
        const elapsed = Math.max(1, Date.now() - startTime);
        const velocity = Math.abs(rawDx) / elapsed;
        categorySwipeXRef.current = 0;
        setCategorySwipeX(0);

        const triggered = Math.abs(rawDx) >= 34 || (Math.abs(rawDx) >= 18 && velocity >= 0.22);
        if (!triggered) return;

        const curIdx = NEWS_CATEGORIES.findIndex((c) => c.id === categoryRef.current);
        if (curIdx === -1) return;
        const nextIdx =
          rawDx < 0
            ? Math.min(NEWS_CATEGORIES.length - 1, curIdx + 1)
            : Math.max(0, curIdx - 1);

        if (nextIdx !== curIdx) {
          setCategory(NEWS_CATEGORIES[nextIdx].id);
          if (window.scrollY > 180) {
            window.scrollTo({top: 0, behavior: 'smooth'});
          }
        }
      }
    };

    el.addEventListener('touchstart', onTouchStart, {passive: true});
    el.addEventListener('touchmove', onTouchMove, {passive: false});
    el.addEventListener('touchend', onTouchEnd, {passive: true});
    el.addEventListener('touchcancel', onTouchEnd, {passive: true});

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isFeedTab]);

  useEffect(() => {
    if (!selectedSourceId || feedScope === 'saved' || loading) return;
    const loadedForSource = allArticles.filter((a) => a.sourceId === selectedSourceId).length;
    const expectedCount = sourceStatus[selectedSourceId]?.articleCount ?? 0;
    const isUnderfilled = loadedForSource === 0 || (expectedCount > 0 && loadedForSource < expectedCount);
    if (!isUnderfilled || attemptedSourceFetchRef.current.has(selectedSourceId)) return;

    attemptedSourceFetchRef.current.add(selectedSourceId);
    let cancelled = false;
    setLoadingSourceId(loadedForSource === 0 ? selectedSourceId : null);

    fetch(`/api/news?sources=${encodeURIComponent(selectedSourceId)}&limit=60`)
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        return (await res.json()) as NewsApiResponse;
      })
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.articles) || data.articles.length === 0) {
          return;
        }
        setAllArticles((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          const additions = data.articles.filter((a) => !seen.has(a.id));
          if (additions.length === 0) return prev;
          const next = [...prev, ...additions];
          setCachedStore({articles: next, fetchedAt: Date.now()});
          return next;
        });
      })
      .catch(() => {
        // Ignore transient source fallback failure
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingSourceId((cur) => (cur === selectedSourceId ? null : cur));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [allArticles, feedScope, loading, selectedSourceId, setCachedStore, sourceStatus]);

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

  const handleOpenArticle = useCallback(
    (article: NewsArticle) => {
      setReadIds((prev) => {
        const safePrev = Array.isArray(prev) ? prev.filter((id) => typeof id === 'string') : [];
        return [article.id, ...safePrev.filter((id) => id !== article.id)].slice(0, MAX_READ_HISTORY);
      });
      setActiveReaderArticle(article);
    },
    [setReadIds],
  );

  const handleClearReadHistory = useCallback(() => {
    setReadIds([]);
    setReadFilter('all');
  }, [setReadFilter, setReadIds]);

  const handleSelectSourceFromFeed = useCallback((sourceId: string | null) => {
    setSelectedSourceId(sourceId);
    if (window.scrollY > 140) {
      window.scrollTo({top: 0, behavior: 'smooth'});
    }
  }, []);

  const handleSelectSourceFromDirectory = (sourceId: string) => {
    setSelectedSourceId(sourceId);
    setCategory('SVE');
    setFeedScope(favoriteIds.includes(sourceId) ? 'favorites' : 'all');
    setActiveTab('najnovije');
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleAddCustomSource = useCallback(
    async (input: {
      name: string;
      feedUrl: string;
      category: Exclude<NewsCategory, 'SVE'>;
    }): Promise<{ok: boolean; message: string}> => {
      const cleanName = input.name.trim();
      const cleanUrl = input.feedUrl.trim();
      if (!cleanName || !cleanUrl) {
        return {ok: false, message: 'Unesi naziv portala i RSS adresu.'};
      }
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(cleanUrl);
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
          return {ok: false, message: 'RSS adresa mora počinjati sa http:// ili https://.'};
        }
      } catch {
        return {ok: false, message: 'Uneta RSS adresa nije ispravna.'};
      }

      const duplicate = allCatalogSources.some((s) =>
        s.feeds.some((f) => f.url.toLowerCase() === parsedUrl.toString().toLowerCase()),
      );
      if (duplicate) {
        return {ok: false, message: 'Ovaj RSS izvor već postoji u katalogu.'};
      }

      const newId = `custom-${Date.now().toString(36)}`;
      const shortName = cleanName.toUpperCase().slice(0, 12);
      const newSource: NewsSource = {
        id: newId,
        name: cleanName,
        shortName,
        group: 'Dnevne / Portali',
        websiteUrl: parsedUrl.origin,
        allowedDomains: [parsedUrl.hostname.toLowerCase()],
        accentColor: '#FF7A00',
        feeds: [{url: parsedUrl.toString(), category: input.category}],
        description: `Prilagođeni RSS izvor (${parsedUrl.hostname})`,
        isCustom: true,
      };

      const {articles: customArticles, status} = await fetchCustomSources([newSource], true);
      const st = status[newId];
      if (!st || st.status === 'error') {
        return {
          ok: false,
          message: 'RSS link nije dostupan ili nije validan RSS/Atom format.',
        };
      }

      setCustomSources((prev) => [
        ...(Array.isArray(prev) ? prev : []),
        newSource,
      ]);
      setFavoriteIds((prev) =>
        prev.includes(newId) ? prev : [newId, ...prev],
      );
      setSourceStatus((prev) => ({...prev, ...status}));

      if (customArticles.length > 0) {
        setAllArticles((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          const additions = customArticles.filter((a) => !seen.has(a.id));
          if (additions.length === 0) return prev;
          const next = [...additions, ...prev];
          setCachedStore({articles: next, fetchedAt: Date.now()});
          return next;
        });
      }

      return {
        ok: true,
        message:
          customArticles.length > 0
            ? `Dodat izvor „${cleanName}“ (${customArticles.length} vesti) u Odabrane.`
            : `Dodat izvor „${cleanName}“ u Odabrane (trenutno bez novih objava).`,
      };
    },
    [allCatalogSources, fetchCustomSources, setCachedStore, setCustomSources, setFavoriteIds],
  );

  const handleRemoveCustomSource = useCallback(
    (sourceId: string) => {
      setCustomSources((prev) =>
        (Array.isArray(prev) ? prev : []).filter((s) => s.id !== sourceId),
      );
      setFavoriteIds((prev) => prev.filter((id) => id !== sourceId));
      setAllArticles((prev) => {
        const next = prev.filter((a) => a.sourceId !== sourceId);
        setCachedStore({articles: next, fetchedAt: Date.now()});
        return next;
      });
      if (selectedSourceId === sourceId) {
        setSelectedSourceId(null);
      }
    },
    [selectedSourceId, setCachedStore, setCustomSources, setFavoriteIds],
  );

  const dropdownSources = useMemo(() => {
    if (feedScope === 'favorites') {
      return favoriteIds
        .map((id) => sourceById.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s));
    }
    if (feedScope === 'saved') {
      const seen = new Set<string>();
      const list: Array<NonNullable<ReturnType<typeof sourceById.get>>> = [];
      for (const entry of savedEntries) {
        if (!seen.has(entry.article.sourceId)) {
          seen.add(entry.article.sourceId);
          const meta = sourceById.get(entry.article.sourceId);
          if (meta) list.push(meta);
        }
      }
      return list;
    }
    return allCatalogSources;
  }, [allCatalogSources, favoriteIds, feedScope, savedEntries, sourceById]);

  const displayedArticles = useMemo(() => {
    let base: NewsArticle[] =
      feedScope === 'saved' ? savedEntries.map((e) => e.article) : allArticles;

    if (selectedSourceId) {
      base = base.filter((a) => a.sourceId === selectedSourceId);
    } else if (feedScope === 'favorites' && favoriteIds.length > 0) {
      const favSet = new Set(favoriteIds);
      base = base.filter((a) => favSet.has(a.sourceId));
    }

    if (category !== 'SVE') {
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

    if (readFilter === 'unread') {
      base = base.filter((a) => !readIdSet.has(a.id));
    } else if (readFilter === 'read') {
      base = base.filter((a) => readIdSet.has(a.id));
    }

    const sorted = [...base];
    if (sortMode === 'popular') {
      sorted.sort((a, b) => b.popularityScore - a.popularityScore);
    } else {
      sorted.sort((a, b) => b.publishedTimestamp - a.publishedTimestamp);
    }

    return sorted;
  }, [
    allArticles,
    category,
    favoriteIds,
    feedScope,
    readFilter,
    readIdSet,
    savedEntries,
    searchQuery,
    selectedSourceId,
    sortMode,
  ]);

  const briefingArticles = useMemo(() => {
    let base: NewsArticle[] =
      feedScope === 'saved' ? savedEntries.map((e) => e.article) : allArticles;

    if (selectedSourceId) {
      base = base.filter((a) => a.sourceId === selectedSourceId);
    } else if (feedScope === 'favorites' && favoriteIds.length > 0) {
      const favSet = new Set(favoriteIds);
      base = base.filter((a) => favSet.has(a.sourceId));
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

    if (readFilter === 'unread') {
      base = base.filter((a) => !readIdSet.has(a.id));
    } else if (readFilter === 'read') {
      base = base.filter((a) => readIdSet.has(a.id));
    }

    const sorted = [...base];
    if (sortMode === 'popular') {
      sorted.sort((a, b) => b.popularityScore - a.popularityScore);
    } else {
      sorted.sort((a, b) => b.publishedTimestamp - a.publishedTimestamp);
    }

    return sorted;
  }, [
    allArticles,
    favoriteIds,
    feedScope,
    readFilter,
    readIdSet,
    savedEntries,
    searchQuery,
    selectedSourceId,
    sortMode,
  ]);

  const analysisScopeLabel = useMemo(() => {
    if (selectedSourceId) {
      return sourceById.get(selectedSourceId)?.name || 'Izabrani portal';
    }
    if (feedScope === 'favorites') return 'Odabrani portali';
    if (feedScope === 'saved') return 'Sačuvane vesti';
    return 'Svi portali';
  }, [feedScope, selectedSourceId, sourceById]);

  const shouldCluster =
    clusterSimilar &&
    isFeedTab &&
    !selectedSourceId &&
    feedScope !== 'saved' &&
    !searchQuery.trim();

  const clusteredArticles = useMemo(
    () =>
      shouldCluster
        ? clusterSimilarStories(displayedArticles)
        : displayedArticles.map((lead) => ({lead, related: []})),
    [displayedArticles, shouldCluster],
  );

  const visibleClusters = useMemo(
    () => clusteredArticles.slice(0, visibleCount),
    [clusteredArticles, visibleCount],
  );

  const navigableArticles = useMemo(() => {
    const leads = clusteredArticles.map((c) => c.lead);
    if (
      activeReaderArticle &&
      !leads.some((a) => a.id === activeReaderArticle.id)
    ) {
      return displayedArticles;
    }
    return leads;
  }, [activeReaderArticle, clusteredArticles, displayedArticles]);

  const activeReaderIndex = useMemo(() => {
    if (!activeReaderArticle) return -1;
    return navigableArticles.findIndex((a) => a.id === activeReaderArticle.id);
  }, [activeReaderArticle, navigableArticles]);

  const prevReaderArticle =
    activeReaderIndex > 0 ? navigableArticles[activeReaderIndex - 1] : null;
  const nextReaderArticle =
    activeReaderIndex >= 0 && activeReaderIndex < navigableArticles.length - 1
      ? navigableArticles[activeReaderIndex + 1]
      : null;

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (
      !sentinel ||
      !isFeedTab ||
      visibleCount >= clusteredArticles.length ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => prev + 18);
        }
      },
      {rootMargin: '400px'},
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [clusteredArticles.length, isFeedTab, visibleCount]);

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
              onClick={() => setSettingsOpen(true)}
              aria-label="Postavke"
              className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-[#161616] border transition-colors ${
                readFilter !== 'all' || scriptMode !== 'original' || !clusterSimilar
                  ? 'border-[#FF7A00]/50 text-[#FF7A00] hover:border-[#FF7A00]'
                  : 'border-white/10 text-neutral-200 hover:text-white hover:border-white/25'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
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
          <div ref={feedContainerRef} className="space-y-5 touch-pan-y overscroll-x-contain">
            {(pullDistance > 4 || pullRefreshing) && (
              <div
                aria-live="polite"
                className="overflow-hidden flex items-center justify-center"
                style={{
                  height: pullRefreshing ? 40 : Math.max(24, Math.min(48, pullDistance * 0.72)),
                }}
              >
                <div
                  className="inline-flex items-center gap-2 text-xs font-medium text-neutral-300 transition-opacity duration-150"
                  style={{
                    opacity: pullRefreshing
                      ? 1
                      : Math.min(1, Math.max(0.25, pullDistance / PULL_REFRESH_THRESHOLD)),
                    transform: pullRefreshing
                      ? 'translate3d(0, 0, 0)'
                      : `translate3d(0, ${Math.min(6, pullDistance * 0.08)}px, 0)`,
                  }}
                >
                  {pullRefreshing ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#FF7A00]" />
                      <span>Osvežavanje vesti...</span>
                    </>
                  ) : pullDistance >= PULL_REFRESH_THRESHOLD ? (
                    <>
                      <ArrowDown className="w-3.5 h-3.5 text-[#FF7A00] rotate-180 transition-transform duration-150" />
                      <span className="text-[#FF7A00]">Pusti za osvežavanje</span>
                    </>
                  ) : (
                    <>
                      <ArrowDown className="w-3.5 h-3.5 text-neutral-400 transition-transform duration-150" />
                      <span>Povuci za osvežavanje</span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Category Tab Strip */}
            <div
              data-no-swipe="true"
              className="border-b border-white/[0.08] -mx-4 px-4 sm:mx-0 sm:px-0"
            >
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
                      ref={(node) => {
                        categoryTabRefs.current[cat.id] = node;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategory(cat.id)}
                      className={`relative min-h-[44px] py-2.5 text-sm sm:text-base font-semibold tracking-wide whitespace-nowrap shrink-0 transition-colors ${
                        active ? 'text-[#FF7A00]' : 'text-neutral-400 hover:text-neutral-200'
                      }`}
                    >
                      {convertSerbianScript(cat.label, scriptMode)}
                      {active && (
                        <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#FF7A00]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feed Scope, Source Selector & Search Toolbar */}
            <div className="space-y-2.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
                  <div className="inline-flex items-center p-1 rounded-xl bg-[#161616] border border-white/[0.08] self-start">
                    <button
                      type="button"
                      onClick={() => {
                        setFeedScope('favorites');
                        setSelectedSourceId(null);
                      }}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        feedScope === 'favorites'
                          ? 'bg-[#FF7A00] text-black font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Odabrane ({favoriteIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedScope('all');
                        setSelectedSourceId(null);
                      }}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        feedScope === 'all'
                          ? 'bg-[#FF7A00] text-black font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Svi portali ({allCatalogSources.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedScope('saved');
                        setSelectedSourceId(null);
                      }}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                        feedScope === 'saved'
                          ? 'bg-[#FF7A00] text-black font-semibold'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      Sačuvano ({savedEntries.length})
                    </button>
                  </div>

                  <div ref={sourceToolbarRef} className="flex items-center gap-2 min-w-0">
                    <SourcePicker
                      sources={dropdownSources}
                      selectedSourceId={selectedSourceId}
                      onSelectSource={handleSelectSourceFromFeed}
                      allLabel={
                        feedScope === 'favorites'
                          ? 'Svi odabrani izvori'
                          : feedScope === 'saved'
                            ? 'Svi sačuvani izvori'
                            : 'Svi izvori'
                      }
                    />

                    <button
                      type="button"
                      onClick={() => setAnalysisOpen(true)}
                      disabled={briefingArticles.length === 0}
                      aria-label="AI pregled tema po kategorijama"
                      className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl bg-[#161616] border border-white/[0.08] text-xs sm:text-sm font-medium text-neutral-200 hover:text-white hover:border-[#FF7A00]/60 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-4 h-4 text-[#FF7A00] shrink-0" />
                      <span>{convertSerbianScript('AI Pregled', scriptMode)}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (mobileSearchOpen) {
                          setMobileSearchOpen(false);
                          setSearchQuery('');
                        } else {
                          setMobileSearchOpen(true);
                          window.setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
                        }
                      }}
                      aria-label={mobileSearchOpen ? 'Zatvori pretragu' : 'Pretraži vesti'}
                      aria-expanded={mobileSearchOpen || searchQuery.length > 0}
                      className={`md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                        mobileSearchOpen || searchQuery.length > 0
                          ? 'bg-[#FF7A00]/15 border-[#FF7A00]/60 text-[#FF7A00]'
                          : 'bg-[#161616] border-white/[0.08] text-neutral-300 hover:text-white'
                      }`}
                    >
                      {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Desktop Inline Search */}
                <div className="hidden md:block relative w-72 shrink-0">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Pretraži naslove..."
                    aria-label="Pretraži vesti"
                    className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#161616] border border-white/[0.08] text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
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

              {/* Mobile Expandable Search Input */}
              {(mobileSearchOpen || searchQuery.length > 0) && (
                <div className="md:hidden relative w-full">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={mobileSearchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Pretraži naslove..."
                    aria-label="Pretraži vesti"
                    className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#161616] border border-white/[0.08] text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Obriši pretragu"
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-neutral-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {/* Subtle inline status strip when read filter is active */}
              {readFilter !== 'all' && (
                <div className="flex items-center justify-between gap-3 text-xs text-neutral-400 pt-0.5">
                  <span>
                    {readFilter === 'unread'
                      ? 'Prikaz: Samo nepročitane vesti'
                      : 'Prikaz: Samo pročitane vesti'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReadFilter('all')}
                    className="text-[#FF7A00] hover:underline font-medium whitespace-nowrap"
                  >
                    Prikaži sve
                  </button>
                </div>
              )}
            </div>

            {/* Feed Content */}
            {Math.abs(categorySwipeX) > 6 && (() => {
              const curIdx = NEWS_CATEGORIES.findIndex((c) => c.id === category);
              const targetIdx = categorySwipeX < 0 ? curIdx + 1 : curIdx - 1;
              const targetCat = NEWS_CATEGORIES[targetIdx];
              if (!targetCat) return null;
              return (
                <div className="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-30 pointer-events-none rounded-xl bg-[#161616]/95 border border-[#FF7A00]/60 px-4 py-1.5 text-xs font-semibold tracking-wide text-[#FF7A00] shadow-xl">
                  {categorySwipeX < 0 ? `${convertSerbianScript(targetCat.label, scriptMode)} →` : `← ${convertSerbianScript(targetCat.label, scriptMode)}`}
                </div>
              );
            })()}
            {loading || (selectedSourceId !== null && loadingSourceId === selectedSourceId) ? (
              <div className="space-y-5" aria-busy="true">
                <div className="h-64 sm:h-80 rounded-2xl bg-[#161616] animate-pulse" />
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {Array.from({length: 6}).map((_, i) => (
                    <div key={i} className="h-72 rounded-2xl bg-[#161616] animate-pulse" />
                  ))}
                </div>
              </div>
            ) : errorMsg && clusteredArticles.length === 0 ? (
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
            ) : clusteredArticles.length === 0 ? (
              <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-8 text-center">
                <p className="font-display text-lg font-semibold text-white">
                  {feedScope === 'saved'
                    ? 'Nema sačuvanih vesti'
                    : readFilter === 'unread'
                      ? 'Sve vesti u ovom prikazu su pročitane'
                      : readFilter === 'read'
                        ? 'Nema pročitanih vesti u ovom prikazu'
                        : 'Nema vesti za izabrani filter'}
                </p>
                <p className="mt-1.5 text-sm text-neutral-400">
                  {feedScope === 'saved'
                    ? 'Dodirni ikonicu obeleživača na bilo kojoj vesti da je sačuvaš za offline čitanje.'
                    : readFilter !== 'all'
                      ? 'Ukloni filter čitanja iz Postavki ili prikaži sve vesti.'
                      : 'Promeni kategoriju, pretragu ili uključi sve portale.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  {readFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setReadFilter('all')}
                      className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold"
                    >
                      Prikaži sve vesti
                    </button>
                  )}
                  {feedScope === 'favorites' && (
                    <button
                      type="button"
                      onClick={() => setFeedScope('all')}
                      className={`inline-flex items-center justify-center h-10 px-5 rounded-xl text-sm font-semibold ${
                        readFilter !== 'all'
                          ? 'bg-[#1E1E1E] border border-white/10 text-white hover:border-white/25'
                          : 'bg-[#FF7A00] text-black'
                      }`}
                    >
                      Prikaži sve portale
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div
                className={`space-y-5 ${
                  categorySwipeX !== 0
                    ? 'transition-none'
                    : 'transition-transform duration-150 ease-out'
                }`}
                style={{
                  transform:
                    categorySwipeX !== 0
                      ? `translate3d(${categorySwipeX}px, 0, 0)`
                      : undefined,
                }}
              >
                {/* Featured Lead Card */}
                <NewsCard
                  article={visibleClusters[0].lead}
                  relatedArticles={visibleClusters[0].related}
                  onOpen={handleOpenArticle}
                  isSaved={savedMap.has(visibleClusters[0].lead.id)}
                  isRead={readIdSet.has(visibleClusters[0].lead.id)}
                  scriptMode={scriptMode}
                  onToggleSave={(art) => handleToggleSaveArticle(art)}
                  featured
                  priority
                  rank={activeTab === 'najcitanije' ? 1 : undefined}
                />

                {/* Grid of Remaining Articles */}
                {visibleClusters.length > 1 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {visibleClusters.slice(1).map((cluster, idx) => (
                      <NewsCard
                        key={cluster.lead.id}
                        article={cluster.lead}
                        relatedArticles={cluster.related}
                        onOpen={handleOpenArticle}
                        isSaved={savedMap.has(cluster.lead.id)}
                        isRead={readIdSet.has(cluster.lead.id)}
                        scriptMode={scriptMode}
                        onToggleSave={(art) => handleToggleSaveArticle(art)}
                        priority={idx < 3}
                        rank={activeTab === 'najcitanije' ? idx + 2 : undefined}
                      />
                    ))}
                  </div>
                )}

                {visibleCount < clusteredArticles.length && (
                  <div ref={loadMoreSentinelRef} className="pt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + 18)}
                      className="h-11 px-6 rounded-xl bg-[#161616] border border-white/10 text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 transition-colors"
                    >
                      Prikaži još vesti ({clusteredArticles.length - visibleCount})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'odabrane' && (
          <FavoritesView
            sources={allCatalogSources}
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
            sources={allCatalogSources}
            sourceStatus={sourceStatus}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            onSelectSource={handleSelectSourceFromDirectory}
            onImportFavorites={(matchedIds) => {
              const existing = new Set(favoriteIds);
              const additions = matchedIds.filter((id) => !existing.has(id));
              if (additions.length > 0) {
                setFavoriteIds([...favoriteIds, ...additions]);
              }
              return additions.length;
            }}
            onAddCustomSource={handleAddCustomSource}
            onRemoveCustomSource={handleRemoveCustomSource}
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

      {isFeedTab &&
        showFloatingPicker &&
        !activeReaderArticle &&
        !settingsOpen &&
        !analysisOpen &&
        dropdownSources.length > 0 && (
          <SourcePicker
            floating
            sources={dropdownSources}
            selectedSourceId={selectedSourceId}
            onSelectSource={handleSelectSourceFromFeed}
            allLabel={
              feedScope === 'favorites'
                ? 'Svi odabrani izvori'
                : feedScope === 'saved'
                  ? 'Svi sačuvani izvori'
                  : 'Svi izvori'
            }
          />
        )}

      <AnalysisModal
        open={analysisOpen}
        onClose={() => setAnalysisOpen(false)}
        category={category}
        scopeLabel={analysisScopeLabel}
        displayedArticles={displayedArticles}
        briefingArticles={briefingArticles}
        scriptMode={scriptMode}
        onOpenArticle={handleOpenArticle}
      />

      <ReaderModal
        article={activeReaderArticle}
        onClose={() => setActiveReaderArticle(null)}
        isSaved={activeReaderArticle ? savedMap.has(activeReaderArticle.id) : false}
        onToggleSave={handleToggleSaveArticle}
        savedContent={
          activeReaderArticle ? savedMap.get(activeReaderArticle.id)?.parsed : null
        }
        scriptMode={scriptMode}
        fontStep={readerFontStep}
        onChangeFontStep={setReaderFontStep}
        prevArticle={prevReaderArticle}
        nextArticle={nextReaderArticle}
        onNavigate={handleOpenArticle}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        scriptMode={scriptMode}
        onChangeScriptMode={setScriptMode}
        readFilter={readFilter}
        onChangeReadFilter={setReadFilter}
        readCount={readIds.length}
        onClearReadHistory={handleClearReadHistory}
        clusterSimilar={clusterSimilar}
        onChangeClusterSimilar={setClusterSimilar}
        readerFontStep={readerFontStep}
        onChangeReaderFontStep={setReaderFontStep}
      />

      <OfflineIndicator />
    </div>
  );
}
