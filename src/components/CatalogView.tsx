import {Download, ExternalLink, Plus, Search, Star, Trash2, Upload, X} from 'lucide-react';
import {useMemo, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {NEWS_CATEGORIES, SOURCES_CATALOG, SOURCE_GROUPS} from '../shared/sources';
import type {NewsCategory, NewsSource, SourceHealthEntry} from '../shared/types';
import {buildCatalogOpml, parseOpmlMatchingSourceIds} from '../utils/opml';

interface CatalogViewProps {
  sources?: NewsSource[];
  sourceStatus?: Record<string, SourceHealthEntry>;
  favoriteIds: string[];
  onToggleFavorite: (sourceId: string) => void;
  onSelectSource: (sourceId: string) => void;
  onImportFavorites: (matchedIds: string[]) => number;
  onAddCustomSource: (input: {
    name: string;
    feedUrl: string;
    category: Exclude<NewsCategory, 'SVE'>;
  }) => Promise<{ok: boolean; message: string}>;
  onRemoveCustomSource?: (sourceId: string) => void;
}

const CUSTOM_GROUP_LABEL = 'Moji RSS izvori';

export function CatalogView({
  sources = SOURCES_CATALOG,
  sourceStatus = {},
  favoriteIds,
  onToggleFavorite,
  onSelectSource,
  onImportFavorites,
  onAddCustomSource,
  onRemoveCustomSource,
}: CatalogViewProps) {
  const [query, setQuery] = useState('');
  const [opmlNotice, setOpmlNotice] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customCategory, setCustomCategory] = useState<Exclude<NewsCategory, 'SVE'>>('VESTI');
  const [submittingCustom, setSubmittingCustom] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const favSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const filteredSources = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.shortName.toLowerCase().includes(q) ||
        s.group.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [query, sources]);

  const healthSummary = useMemo(() => {
    let tracked = 0;
    let ok = 0;
    for (const s of sources) {
      const st = sourceStatus[s.id];
      if (!st) continue;
      tracked += 1;
      if (st.status === 'ok') ok += 1;
    }
    return {tracked, ok};
  }, [sourceStatus, sources]);

  const handleExportOpml = () => {
    const opml = buildCatalogOpml();
    const blob = new Blob([opml], {type: 'text/x-opml+xml;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'serbian-news-izvori.opml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setOpmlNotice(`Preuzet OPML fajl sa ${SOURCES_CATALOG.length} izvora.`);
  };

  const handleImportOpmlFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const xml = await file.text();
      const {matchedIds, totalOutlines} = parseOpmlMatchingSourceIds(xml);
      if (matchedIds.length === 0) {
        setOpmlNotice(
          totalOutlines > 0
            ? 'Nijedan portal iz OPML fajla nije prepoznat u katalogu.'
            : 'Izabrani fajl ne sadrži validne OPML izvore.',
        );
        return;
      }
      const addedCount = onImportFavorites(matchedIds);
      setOpmlNotice(
        addedCount > 0
          ? `Uvezeno ${matchedIds.length} portala (${addedCount} novih dodato u Odabrane).`
          : `Svih ${matchedIds.length} prepoznatih portala već su u Odabranim.`,
      );
    } catch {
      setOpmlNotice('Greška pri čitanju OPML fajla.');
    }
  };

  const handleSubmitCustom = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingCustom) return;
    setSubmittingCustom(true);
    try {
      const result = await onAddCustomSource({
        name: customName,
        feedUrl: customUrl,
        category: customCategory,
      });
      setOpmlNotice(result.message);
      if (result.ok) {
        setCustomName('');
        setCustomUrl('');
        setCustomCategory('VESTI');
        setShowAddForm(false);
      }
    } finally {
      setSubmittingCustom(false);
    }
  };

  const renderStatusDot = (sourceId: string) => {
    const entry = sourceStatus[sourceId];
    if (!entry) return null;
    if (entry.status === 'ok') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-emerald-400 font-mono-tabular">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
          {entry.articleCount}
        </span>
      );
    }
    if (entry.status === 'empty') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-amber-400">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
          Prazan
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-rose-400">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
        Nedostupan
      </span>
    );
  };

  const customItems = filteredSources.filter((s) => s.isCustom);

  const renderSourceCard = (source: NewsSource) => {
    const isFav = favSet.has(source.id);
    return (
      <div
        key={source.id}
        className="flex items-start justify-between gap-2 rounded-2xl bg-[#161616] border border-white/[0.08] p-4 hover:border-white/20 transition-colors"
      >
        <button
          type="button"
          onClick={() => onSelectSource(source.id)}
          className="flex-1 min-w-0 text-left group"
        >
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
            <span className="text-[13px] font-semibold tracking-wider text-[#FF7A00]">
              {source.shortName}
            </span>
            <span className="text-neutral-600" aria-hidden="true">
              ·
            </span>
            <span className="text-[13px] text-neutral-500 font-mono-tabular">
              {source.feeds.length} {source.feeds.length === 1 ? 'feed' : 'feeda'}
            </span>
            {sourceStatus[source.id] && (
              <>
                <span className="text-neutral-600" aria-hidden="true">
                  ·
                </span>
                {renderStatusDot(source.id)}
              </>
            )}
          </div>
          <h3 className="mt-1 font-display text-[19px] font-bold text-white group-hover:text-[#FF7A00] transition-colors truncate">
            {source.name}
          </h3>
          <p className="mt-1 text-[15px] text-neutral-400 line-clamp-2 leading-relaxed">
            {source.description}
          </p>
        </button>

        <div className="flex flex-col items-center gap-1 shrink-0 -mr-1.5 -mt-1.5">
          <button
            type="button"
            onClick={() => onToggleFavorite(source.id)}
            aria-label={
              isFav ? `Ukloni ${source.name} iz odabranih` : `Dodaj ${source.name} u odabrane`
            }
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/5 transition-colors"
          >
            <Star
              className={`w-5 h-5 transition-colors ${
                isFav
                  ? 'fill-[#FF7A00] text-[#FF7A00]'
                  : 'text-neutral-500 hover:text-neutral-200'
              }`}
            />
          </button>

          {source.isCustom && onRemoveCustomSource ? (
            <button
              type="button"
              onClick={() => onRemoveCustomSource(source.id)}
              aria-label={`Obriši RSS izvor ${source.name}`}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-rose-400 hover:bg-white/5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <a
              href={source.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Otvori sajt ${source.name}`}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-7">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Katalog izvora
            </h1>
            <p className="mt-1 text-base text-neutral-400">
              {sources.length} portala
              {healthSummary.tracked > 0 && (
                <span className="text-neutral-300">
                  {' '}
                  · {healthSummary.ok} aktivnih
                </span>
              )}
              . Dodirni zvezdicu za Odabrane ili dodaj sopstveni RSS.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className={`min-h-[44px] px-3.5 inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  showAddForm
                    ? 'bg-[#FF7A00] border-[#FF7A00] text-black'
                    : 'bg-[#161616] border-[#FF7A00]/45 text-[#FF7A00] hover:border-[#FF7A00]'
                }`}
              >
                <Plus className="w-4 h-4" />
                Dodaj RSS
              </button>

              <button
                type="button"
                onClick={handleExportOpml}
                className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#161616] border border-white/10 text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4 text-[#FF7A00]" />
                Preuzmi OPML
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#161616] border border-white/10 text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-[#FF7A00]" />
                Uvezi OPML
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".opml,.xml,text/xml,application/xml"
                onChange={handleImportOpmlFile}
                className="hidden"
                aria-label="Uvezi OPML fajl"
              />
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Pretraži portale..."
                aria-label="Pretraži portale u katalogu"
                className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#161616] border border-white/10 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Obriši pretragu"
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-neutral-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSubmitCustom}
            className="rounded-2xl bg-[#161616] border border-white/10 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-white">
                Dodaj sopstveni RSS izvor
              </h2>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label="Zatvori formu"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Naziv portala (npr. Moj Blog)"
                aria-label="Naziv RSS portala"
                className="sm:col-span-4 h-11 px-3.5 rounded-xl bg-black/70 border border-white/10 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
              />
              <input
                type="url"
                required
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://primer.rs/feed/"
                aria-label="URL RSS feeda"
                className="sm:col-span-5 h-11 px-3.5 rounded-xl bg-black/70 border border-white/10 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
              />
              <select
                value={customCategory}
                onChange={(e) =>
                  setCustomCategory(e.target.value as Exclude<NewsCategory, 'SVE'>)
                }
                aria-label="Kategorija RSS izvora"
                className="sm:col-span-3 h-11 px-3 rounded-xl bg-black/70 border border-white/10 text-sm text-white focus:outline-none focus:border-[#FF7A00]"
              >
                {NEWS_CATEGORIES.filter((c) => c.id !== 'SVE').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="h-10 px-4 rounded-xl bg-[#1E1E1E] border border-white/10 text-xs font-medium text-neutral-300 hover:text-white"
              >
                Otkaži
              </button>
              <button
                type="submit"
                disabled={submittingCustom}
                className="h-10 px-5 rounded-xl bg-[#FF7A00] text-black text-xs font-semibold hover:bg-[#ff8c1a] disabled:opacity-50 transition-colors"
              >
                {submittingCustom ? 'Proveravam RSS...' : 'Sačuvaj izvor'}
              </button>
            </div>
          </form>
        )}

        {opmlNotice && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#161616] border border-[#FF7A00]/35 px-4 py-2.5 text-xs text-neutral-200">
            <span>{opmlNotice}</span>
            <button
              type="button"
              onClick={() => setOpmlNotice(null)}
              aria-label="Zatvori obaveštenje"
              className="text-neutral-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {filteredSources.length === 0 ? (
        <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-8 text-center text-sm text-neutral-400">
          Nema portala koji odgovaraju pretrazi „{query}”.
        </div>
      ) : (
        <div className="space-y-8">
          {customItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-white">
                  {CUSTOM_GROUP_LABEL}
                </h2>
                <span className="font-mono-tabular text-xs text-neutral-500">
                  {customItems.length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {customItems.map((source) => renderSourceCard(source))}
              </div>
            </div>
          )}

          {SOURCE_GROUPS.map((group) => {
            const items = filteredSources.filter((s) => !s.isCustom && s.group === group);
            if (items.length === 0) return null;

            return (
              <div key={group} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-white">{group}</h2>
                  <span className="font-mono-tabular text-xs text-neutral-500">
                    {items.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {items.map((source) => renderSourceCard(source))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
