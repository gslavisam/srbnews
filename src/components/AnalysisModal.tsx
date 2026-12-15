import {
  AlertCircle,
  ArrowUpRight,
  Layers,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {convertSerbianScript, type SerbianScriptMode} from '../shared/serbianScript';
import type {
  AiAnalysisMode,
  AiAnalyzeResponse,
  AiArticleInput,
  AiProviderSelection,
  AiProvidersResponse,
  NewsArticle,
  NewsCategory,
} from '../shared/types';

interface AnalysisModalProps {
  open: boolean;
  onClose: () => void;
  category: NewsCategory;
  scopeLabel: string;
  displayedArticles: NewsArticle[];
  briefingArticles: NewsArticle[];
  scriptMode: SerbianScriptMode;
  onOpenArticle: (article: NewsArticle) => void;
}

const PROVIDER_SHORT_LABEL: Record<string, string> = {
  anthropic: 'Anthropic Claude',
  nvidia: 'NVIDIA NIM',
  gemini: 'Google Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
};

function toAiInputs(list: NewsArticle[]): AiArticleInput[] {
  return list.map((a) => ({
    id: a.id,
    title: a.title,
    summary: a.summary,
    category: a.category,
    sourceShortName: a.sourceShortName,
    sourceName: a.sourceName,
  }));
}

export function AnalysisModal({
  open,
  onClose,
  category,
  scopeLabel,
  displayedArticles,
  briefingArticles,
  scriptMode,
  onOpenArticle,
}: AnalysisModalProps) {
  const defaultMode: AiAnalysisMode = category === 'SVE' ? 'briefing' : 'category';
  const [mode, setMode] = useState<AiAnalysisMode>(defaultMode);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderSelection>('auto');
  const [providersInfo, setProvidersInfo] = useState<AiProvidersResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiAnalyzeResponse | null>(null);

  const clientCacheRef = useRef<Map<string, AiAnalyzeResponse>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  const t = useCallback(
    (text: string) => convertSerbianScript(text, scriptMode),
    [scriptMode],
  );

  // Sync default mode whenever modal opens for a new category
  useEffect(() => {
    if (open) {
      setMode(category === 'SVE' ? 'briefing' : 'category');
    }
  }, [open, category]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || providersInfo) return;
    let cancelled = false;
    fetch('/api/ai-providers')
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AiProvidersResponse;
      })
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.providers)) {
          setProvidersInfo(data);
        }
      })
      .catch(() => {
        // Ignore provider list pre-fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [open, providersInfo]);

  const activeArticles = useMemo(
    () => (mode === 'briefing' ? briefingArticles : displayedArticles),
    [briefingArticles, displayedArticles, mode],
  );

  const articleById = useMemo(() => {
    const map = new Map<string, NewsArticle>();
    for (const art of briefingArticles) {
      map.set(art.id, art);
    }
    for (const art of displayedArticles) {
      map.set(art.id, art);
    }
    return map;
  }, [briefingArticles, displayedArticles]);

  const runAnalysis = useCallback(
    async (forceRefresh = false) => {
      if (!open) return;
      if (activeArticles.length === 0) {
        setResult(null);
        setError('Nema dostupnih vesti za analizu u izabranom prikazu.');
        return;
      }

      const payloadArticles = toAiInputs(activeArticles);
      const cacheKey = `${mode}|${category}|${scopeLabel}|${selectedProvider}|${payloadArticles
        .slice(0, 12)
        .map((a) => a.id)
        .join(',')}`;

      if (!forceRefresh) {
        const cached = clientCacheRef.current.get(cacheKey);
        if (cached) {
          setError(null);
          setLoading(false);
          setResult(cached);
          return;
        }
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const res = await fetch('/api/ai-analyze', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            mode,
            category,
            scopeLabel,
            provider: selectedProvider,
            articles: payloadArticles,
            forceRefresh,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Server je vratio neispravan odgovor.');
        }

        const json = (await res.json()) as AiAnalyzeResponse & {error?: string};
        if (!res.ok) {
          throw new Error(json.error || 'AI analiza nije uspela.');
        }

        clientCacheRef.current.set(cacheKey, json);
        setResult(json);
      } catch (err) {
        if ((err as {name?: string})?.name === 'AbortError') return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Nije moguće pokrenuti AI analizu.';
        setError(msg);
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [activeArticles, category, mode, open, scopeLabel, selectedProvider],
  );

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    void runAnalysis(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [open, runAnalysis]);

  if (!open) return null;

  const configuredProviders = (providersInfo?.providers || []).filter((p) => p.configured);
  const categoryTitle =
    category === 'SVE' ? 'Glavne teme (Sve vesti)' : `Kategorija: ${category}`;

  return (
    <div
      className="fixed inset-0 z-[45] bg-black/80 backdrop-blur-sm flex items-end sm:items-center sm:justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI pregled tema"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[90vh] supports-[height:100dvh]:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[#121212] border-t sm:border border-white/10 flex flex-col pb-safe shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-neutral-700 rounded-full mx-auto mt-3 mb-1 shrink-0" />

        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FF7A00]/15 border border-[#FF7A00]/35 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#FF7A00]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                {t('AI Pregled tema')}
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                {t(scopeLabel)} · {activeArticles.length} {t('objava u obradi')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void runAnalysis(true)}
              disabled={loading}
              aria-label="Osveži AI analizu"
              title="Generiši ponovo"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#1B1B1B] border border-white/[0.08] text-neutral-300 hover:text-white hover:border-white/25 disabled:opacity-45 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#FF7A00]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zatvori AI pregled"
              className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher + Optional Provider Selector */}
        <div className="px-5 py-3 border-b border-white/[0.06] bg-[#141414] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Način AI analize"
            className="grid grid-cols-2 p-1 rounded-xl bg-[#1B1B1B] border border-white/[0.08]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'category'}
              onClick={() => setMode('category')}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'category'
                  ? 'bg-[#FF7A00] text-black font-semibold'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              {t(categoryTitle)}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'briefing'}
              onClick={() => setMode('briefing')}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                mode === 'briefing'
                  ? 'bg-[#FF7A00] text-black font-semibold'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t('Sve kategorije')}</span>
            </button>
          </div>

          {configuredProviders.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-neutral-400 shrink-0">
              <span className="hidden sm:inline">{t('Model:')}</span>
              <select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value as AiProviderSelection)}
                aria-label="Izaberi AI provajdera"
                className="h-9 px-2.5 rounded-lg bg-[#1B1B1B] border border-white/[0.08] text-xs text-neutral-200 focus:outline-none focus:border-[#FF7A00]"
              >
                <option value="auto">
                  Auto ({configuredProviders.map((p) => PROVIDER_SHORT_LABEL[p.id] || p.label).join(' → ')})
                </option>
                {configuredProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.model})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
          {loading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-16 rounded-xl bg-[#1A1A1A] animate-pulse" />
              <div className="h-28 rounded-xl bg-[#1A1A1A] animate-pulse" />
              <div className="h-28 rounded-xl bg-[#1A1A1A] animate-pulse" />
              <div className="h-24 rounded-xl bg-[#1A1A1A] animate-pulse" />
            </div>
          ) : error ? (
            <div className="rounded-xl bg-[#1A1A1A] border border-red-500/30 p-5 text-center space-y-3">
              <AlertCircle className="w-6 h-6 text-red-400 mx-auto" />
              <p className="text-sm text-neutral-200">{t(error)}</p>
              <button
                type="button"
                onClick={() => void runAnalysis(true)}
                className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#FF7A00] text-black text-xs font-semibold hover:bg-[#ff8c1a] transition-colors"
              >
                {t('Pokušaj ponovo')}
              </button>
            </div>
          ) : result ? (
            <>
              {/* Lead Summary */}
              <div className="rounded-xl bg-[#171717] border border-white/[0.08] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FF7A00] mb-1">
                  {t('Opšti pregled')}
                </div>
                <p className="text-sm text-neutral-100 leading-relaxed">
                  {t(result.data.summaryLead)}
                </p>
              </div>

              {/* Topics or Category Sections */}
              {result.data.mode === 'category' ? (
                <div className="space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-0.5">
                    {t('Teme koje se obrađuju')}
                  </div>
                  {result.data.topics.map((topic, idx) => {
                    const linked = topic.articleIds
                      .map((id) => articleById.get(id))
                      .filter((a): a is NewsArticle => Boolean(a));

                    return (
                      <section
                        key={`${idx}-${topic.title}`}
                        className="rounded-xl bg-[#181818] border border-white/[0.08] p-4 space-y-2.5"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 w-5 h-5 rounded-md bg-[#FF7A00]/15 text-[#FF7A00] font-mono-tabular text-[11px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h3 className="font-display text-sm sm:text-[15px] font-semibold text-white leading-snug">
                            {t(topic.title)}
                          </h3>
                        </div>
                        <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                          {t(topic.overview)}
                        </p>
                        {linked.length > 0 && (
                          <div className="pt-1 flex flex-wrap gap-1.5">
                            {linked.map((art) => (
                              <button
                                key={art.id}
                                type="button"
                                onClick={() => onOpenArticle(art)}
                                className="max-w-full inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111111] border border-white/[0.08] hover:border-[#FF7A00]/60 text-left transition-colors group"
                              >
                                <span className="text-[10px] font-bold uppercase tracking-wide text-[#FF7A00] shrink-0">
                                  {art.sourceShortName}
                                </span>
                                <span className="text-[11px] text-neutral-300 group-hover:text-white truncate max-w-[230px] sm:max-w-[340px]">
                                  {t(art.title)}
                                </span>
                                <ArrowUpRight className="w-3 h-3 text-neutral-500 group-hover:text-[#FF7A00] shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 px-0.5">
                    {t('Pregled po klasifikacijama')}
                  </div>
                  {result.data.sections.map((section, idx) => {
                    const linked = section.articleIds
                      .map((id) => articleById.get(id))
                      .filter((a): a is NewsArticle => Boolean(a));

                    return (
                      <section
                        key={`${section.category}-${idx}`}
                        className="rounded-xl bg-[#181818] border border-white/[0.08] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#FF7A00]/15 border border-[#FF7A00]/30 text-[10px] font-bold uppercase tracking-wider text-[#FF7A00]">
                            {t(section.category)}
                          </span>
                          <h3 className="font-display text-sm sm:text-[15px] font-semibold text-white leading-snug">
                            {t(section.headlineTopic)}
                          </h3>
                        </div>
                        <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                          {t(section.overview)}
                        </p>
                        {linked.length > 0 && (
                          <div className="pt-1 flex flex-wrap gap-1.5">
                            {linked.map((art) => (
                              <button
                                key={art.id}
                                type="button"
                                onClick={() => onOpenArticle(art)}
                                className="max-w-full inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111111] border border-white/[0.08] hover:border-[#FF7A00]/60 text-left transition-colors group"
                              >
                                <span className="text-[10px] font-bold uppercase tracking-wide text-[#FF7A00] shrink-0">
                                  {art.sourceShortName}
                                </span>
                                <span className="text-[11px] text-neutral-300 group-hover:text-white truncate max-w-[230px] sm:max-w-[340px]">
                                  {t(art.title)}
                                </span>
                                <ArrowUpRight className="w-3 h-3 text-neutral-500 group-hover:text-[#FF7A00] shrink-0" />
                              </button>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}

              {/* Conclusion */}
              <div className="rounded-xl bg-[#FF7A00]/[0.08] border border-[#FF7A00]/30 p-4 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FF7A00]">
                  {t('Zaključak')}
                </div>
                <p className="text-sm text-neutral-100 leading-relaxed">
                  {t(result.data.conclusion)}
                </p>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer Meta */}
        {result && !loading && !error && (
          <div className="px-5 py-2.5 border-t border-white/[0.08] bg-[#101010] flex items-center justify-between gap-3 text-[11px] text-neutral-500 shrink-0">
            <span className="truncate">
              {PROVIDER_SHORT_LABEL[result.provider] || result.provider} · {result.model}
            </span>
            <span className="shrink-0 font-mono-tabular">
              {result.cached ? t('Keširano · ') : ''}
              {result.analyzedCount} {t('vesti')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
