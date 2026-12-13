import {Minus, Plus, RotateCcw, X} from 'lucide-react';
import {useEffect} from 'react';
import type {SerbianScriptMode} from '../shared/serbianScript';

export type ReadFilterMode = 'all' | 'unread' | 'read';

const READER_FONT_PX = [20, 23, 25, 28, 31, 34] as const;

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  scriptMode: SerbianScriptMode;
  onChangeScriptMode: (mode: SerbianScriptMode) => void;
  readFilter: ReadFilterMode;
  onChangeReadFilter: (mode: ReadFilterMode) => void;
  readCount: number;
  onClearReadHistory: () => void;
  clusterSimilar: boolean;
  onChangeClusterSimilar: (enabled: boolean) => void;
  readerFontStep: number;
  onChangeReaderFontStep: (step: number) => void;
}

export function SettingsModal({
  open,
  onClose,
  scriptMode,
  onChangeScriptMode,
  readFilter,
  onChangeReadFilter,
  readCount,
  onClearReadHistory,
  clusterSimilar,
  onChangeClusterSimilar,
  readerFontStep,
  onChangeReaderFontStep,
}: SettingsModalProps) {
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

  if (!open) return null;

  const safeStep = Math.min(Math.max(readerFontStep, 0), READER_FONT_PX.length - 1);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center sm:justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Postavke"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] rounded-t-3xl sm:rounded-2xl bg-[#121212] border-t sm:border border-white/10 flex flex-col pb-safe shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-neutral-700 rounded-full mx-auto mt-3 mb-1 shrink-0" />

        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <h2 className="font-display text-lg font-bold text-white">Postavke</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zatvori postavke"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-neutral-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-white/[0.08]">
          {/* Script Mode */}
          <section className="px-5 py-4 space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold text-white">Pismo prikaza</h3>
              <p className="mt-0.5 text-xs text-neutral-400">
                Preslovljava naslove, sažetke i tekst u režimu čitanja.
              </p>
            </div>
            <div
              role="group"
              aria-label="Pismo prikaza vesti"
              className="grid grid-cols-3 p-1 rounded-xl bg-[#1B1B1B] border border-white/[0.08]"
            >
              {(
                [
                  {id: 'original', label: 'Original'},
                  {id: 'latin', label: 'Latinica'},
                  {id: 'cyrillic', label: 'Ћирилица'},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeScriptMode(opt.id)}
                  aria-pressed={scriptMode === opt.id}
                  className={`min-h-[38px] px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    scriptMode === opt.id
                      ? 'bg-[#FF7A00] text-black font-semibold'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Read / Unread Filter */}
          <section className="px-5 py-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Pročitane vesti</h3>
              <p className="mt-0.5 text-xs text-neutral-400">
                Filtriraj prikaz po tome da li si članak već otvorio.
              </p>
            </div>
            <div
              role="group"
              aria-label="Filter pročitanih vesti"
              className="grid grid-cols-3 p-1 rounded-xl bg-[#1B1B1B] border border-white/[0.08]"
            >
              {(
                [
                  {id: 'all', label: 'Sve vesti'},
                  {id: 'unread', label: 'Nepročitane'},
                  {id: 'read', label: 'Pročitane'},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeReadFilter(opt.id)}
                  aria-pressed={readFilter === opt.id}
                  className={`min-h-[38px] px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    readFilter === opt.id
                      ? 'bg-[#FF7A00] text-black font-semibold'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs text-neutral-400 font-mono-tabular">
                Otvoreno članaka: {readCount}
              </span>
              <button
                type="button"
                onClick={onClearReadHistory}
                disabled={readCount === 0}
                className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1B1B1B] border border-white/[0.08] text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Očisti istoriju</span>
              </button>
            </div>
          </section>

          {/* Feed & Reader Preferences */}
          <section className="px-5 py-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">Grupisanje istih vesti</h3>
                <p className="mt-0.5 text-xs text-neutral-400">
                  Spaja objave o istoj temi sa više portala pod jednu karticu.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={clusterSimilar}
                aria-label="Grupisanje istih vesti"
                onClick={() => onChangeClusterSimilar(!clusterSimilar)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  clusterSimilar
                    ? 'bg-[#FF7A00] border-[#FF7A00]'
                    : 'bg-[#1F1F1F] border-white/15'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-black transition-transform ${
                    clusterSimilar ? 'translate-x-6' : 'translate-x-1 bg-neutral-300'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">Tekst u čitaču</h3>
                <p className="mt-0.5 text-xs text-neutral-400">
                  Veličina slova prilikom čitanja celog članka.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-xl bg-[#1B1B1B] border border-white/[0.08] p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeReaderFontStep(Math.max(0, safeStep - 1))}
                  disabled={safeStep === 0}
                  aria-label="Smanji veličinu teksta"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono-tabular text-neutral-200 px-1.5 min-w-[42px] text-center">
                  {READER_FONT_PX[safeStep]}px
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeReaderFontStep(Math.min(READER_FONT_PX.length - 1, safeStep + 1))
                  }
                  disabled={safeStep === READER_FONT_PX.length - 1}
                  aria-label="Povećaj veličinu teksta"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-neutral-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
