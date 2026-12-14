import {Check, ChevronDown, ChevronUp, Layers, Search, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {NewsSource} from '../shared/types';

interface SourcePickerProps {
  sources: NewsSource[];
  selectedSourceId: string | null;
  onSelectSource: (sourceId: string | null) => void;
  allLabel: string;
  floating?: boolean;
}

export function SourcePicker({
  sources,
  selectedSourceId,
  onSelectSource,
  allLabel,
  floating = false,
}: SourcePickerProps) {
  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleChange = () => setIsMobile(mq.matches);
    handleChange();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  useEffect(() => {
    if (!open) {
      setFilterText('');
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!isMobile && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);

    const prevOverflow = document.body.style.overflow;
    if (isMobile) {
      document.body.style.overflow = 'hidden';
    } else if (sources.length > 6) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
      if (isMobile) {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [open, isMobile, sources.length]);

  const selectedSource = useMemo(
    () => sources.find((s) => s.id === selectedSourceId) || null,
    [selectedSourceId, sources],
  );

  const filteredSources = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.shortName.toLowerCase().includes(q) ||
        s.group.toLowerCase().includes(q),
    );
  }, [filterText, sources]);

  const handleChoose = (sourceId: string | null) => {
    onSelectSource(sourceId);
    setOpen(false);
  };

  const listContent = (
    <>
      {sources.length > 6 && (
        <div className="px-3.5 py-2.5 border-b border-white/[0.08] shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Pronađi portal..."
              aria-label="Pronađi izvor u listi"
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-black/60 border border-white/[0.08] text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-[#FF7A00]"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Obriši filter izvora"
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center text-neutral-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div
        role="listbox"
        aria-label="Izvori vesti"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y divide-y divide-white/[0.06]"
      >
        {!filterText.trim() && (
          <button
            type="button"
            role="option"
            aria-selected={selectedSourceId === null}
            onClick={() => handleChoose(null)}
            className={`w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
              selectedSourceId === null
                ? 'bg-[#FF7A00]/10 text-[#FF7A00]'
                : 'text-neutral-200 hover:bg-white/[0.04]'
            }`}
          >
            <div className="min-w-0">
              <div className="text-base font-semibold truncate">{allLabel}</div>
              <div className="text-sm text-neutral-500 font-mono-tabular">
                {sources.length} {sources.length === 1 ? 'izvor' : 'izvora'}
              </div>
            </div>
            {selectedSourceId === null && <Check className="w-4 h-4 text-[#FF7A00] shrink-0" />}
          </button>
        )}

        {filteredSources.length === 0 ? (
          <div className="px-4 py-6 text-center text-base text-neutral-500">
            Nema izvora za „{filterText}“
          </div>
        ) : (
          filteredSources.map((src) => {
            const active = selectedSourceId === src.id;
            return (
              <button
                key={src.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => handleChoose(src.id)}
                className={`w-full min-h-[52px] px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                  active ? 'bg-[#FF7A00]/10 text-[#FF7A00]' : 'text-neutral-200 hover:bg-white/[0.04]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-base font-medium truncate">{src.name}</div>
                  <div className="text-sm text-neutral-500 truncate">{src.group}</div>
                </div>
                {active && <Check className="w-4 h-4 text-[#FF7A00] shrink-0" />}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div
      ref={containerRef}
      className={
        floating
          ? 'fixed right-4 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] lg:bottom-6 lg:right-6 z-30'
          : 'relative min-w-[180px] sm:min-w-[220px] flex-1 sm:flex-initial'
      }
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filtriraj vesti po izvoru"
        className={
          floating
            ? `min-h-[44px] px-3.5 rounded-xl bg-[#161616]/95 backdrop-blur-md border text-sm font-medium inline-flex items-center gap-2 shadow-2xl transition-colors focus:outline-none focus:border-[#FF7A00] ${
                selectedSource
                  ? 'border-[#FF7A00]/65 text-[#FF7A00]'
                  : 'border-white/15 text-neutral-100 hover:border-white/30'
              }`
            : `w-full min-h-[44px] px-3.5 rounded-xl bg-[#161616] border text-sm font-medium inline-flex items-center justify-between gap-2 transition-colors focus:outline-none focus:border-[#FF7A00] ${
                selectedSource
                  ? 'border-[#FF7A00]/60 text-[#FF7A00]'
                  : 'border-white/[0.08] text-neutral-200 hover:border-white/20'
              }`
        }
      >
        {floating ? (
          <>
            <Layers className="w-4 h-4 text-[#FF7A00] shrink-0" />
            <span className="max-w-[130px] truncate whitespace-nowrap">
              {selectedSource ? selectedSource.shortName : 'Izvori'}
            </span>
            <ChevronUp
              className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform duration-150 ${
                open ? 'rotate-180 text-[#FF7A00]' : ''
              }`}
            />
          </>
        ) : (
          <>
            <span className="truncate whitespace-nowrap">
              {selectedSource ? selectedSource.name : allLabel}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform duration-150 ${
                open ? 'rotate-180 text-[#FF7A00]' : ''
              }`}
            />
          </>
        )}
      </button>

      {open &&
        isMobile &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Izaberi izvor vesti"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[82vh] supports-[height:100dvh]:max-h-[82dvh] rounded-t-3xl bg-[#121212] border-t border-white/10 flex flex-col pb-safe shadow-2xl"
            >
              <div className="w-10 h-1.5 bg-neutral-700 rounded-full mx-auto mt-3 mb-1 shrink-0" />
              <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h2 className="font-display text-base font-bold text-white truncate">
                    Izaberi izvor
                  </h2>
                  <span className="text-xs text-neutral-500 font-mono-tabular shrink-0">
                    ({sources.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Zatvori listu izvora"
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {listContent}
            </div>
          </div>,
          document.body,
        )}

      {open && !isMobile && (
        <div
          className={`absolute right-0 z-50 w-80 max-h-[420px] rounded-2xl bg-[#161616] border border-white/15 shadow-2xl flex flex-col overflow-hidden ${
            floating ? 'bottom-full mb-2' : 'left-0 right-auto top-full mt-2'
          }`}
        >
          {listContent}
        </div>
      )}
    </div>
  );
}
