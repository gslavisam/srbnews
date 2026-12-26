import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Minus,
  Plus,
  Share2,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useLocalStorage} from '../hooks/useLocalStorage';
import {cleanDecodedText} from '../shared/htmlEntities';
import {convertSerbianScript, type SerbianScriptMode} from '../shared/serbianScript';
import type {NewsArticle, ParsedArticleResponse} from '../shared/types';
import {formatExactDateTime, formatSerbianRelativeTime} from '../utils/time';

interface ReaderModalProps {
  article: NewsArticle | null;
  onClose: () => void;
  isSaved: boolean;
  onToggleSave: (article: NewsArticle, parsed?: ParsedArticleResponse | null) => void;
  savedContent?: ParsedArticleResponse | null;
  scriptMode?: SerbianScriptMode;
  fontStep?: number;
  onChangeFontStep?: (step: number) => void;
  prevArticle?: NewsArticle | null;
  nextArticle?: NewsArticle | null;
  onNavigate?: (article: NewsArticle) => void;
}

const FONT_SIZES = [
  {
    px: 20,
    body: 'text-[20px] leading-[1.7]',
    h1: 'text-[26px] sm:text-[38px]',
    h2: 'text-[22px] sm:text-[26px]',
    h3: 'text-[19px]',
  },
  {
    px: 23,
    body: 'text-[23px] leading-[1.68]',
    h1: 'text-[29px] sm:text-[40px]',
    h2: 'text-[25px] sm:text-[29px]',
    h3: 'text-[22px]',
  },
  {
    px: 25,
    body: 'text-[25px] leading-[1.64]',
    h1: 'text-[31px] sm:text-[42px]',
    h2: 'text-[27px] sm:text-[31px]',
    h3: 'text-[24px]',
  },
  {
    px: 28,
    body: 'text-[28px] leading-[1.6]',
    h1: 'text-[33px] sm:text-[44px]',
    h2: 'text-[29px] sm:text-[33px]',
    h3: 'text-[26px]',
  },
  {
    px: 31,
    body: 'text-[31px] leading-[1.58]',
    h1: 'text-[35px] sm:text-[46px]',
    h2: 'text-[31px] sm:text-[35px]',
    h3: 'text-[28px]',
  },
  {
    px: 34,
    body: 'text-[34px] leading-[1.55]',
    h1: 'text-[37px] sm:text-[48px]',
    h2: 'text-[33px] sm:text-[37px]',
    h3: 'text-[30px]',
  },
] as const;

export function ReaderModal({
  article,
  onClose,
  isSaved,
  onToggleSave,
  savedContent,
  scriptMode = 'original',
  fontStep: controlledFontStep,
  onChangeFontStep,
  prevArticle = null,
  nextArticle = null,
  onNavigate,
}: ReaderModalProps) {
  const [storedFontStep, setStoredFontStep] = useLocalStorage<number>(
    'novine_srb_reader_font_step',
    1,
  );
  const fontStep = typeof controlledFontStep === 'number' ? controlledFontStep : storedFontStep;
  const setFontStep = (updater: (prev: number) => number) => {
    const next = updater(fontStep);
    if (onChangeFontStep) {
      onChangeFontStep(next);
    } else {
      setStoredFontStep(next);
    }
  };
  const [parsed, setParsed] = useState<ParsedArticleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [isClosingBySwipe, setIsClosingBySwipe] = useState(false);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    locked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);
  const latestDxRef = useRef(0);
  const isClosingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setSwipeOffsetX(0);
    setIsSwiping(false);
    setIsClosingBySwipe(false);
    latestDxRef.current = 0;
    isClosingRef.current = false;
    touchStartRef.current = null;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (!article) {
      setParsed(null);
      return;
    }

    setImgFailed(false);
    setCopied(false);
    sheetRef.current?.scrollTo({top: 0, behavior: 'auto'});

    if (savedContent && savedContent.blocks.length > 0) {
      setParsed(savedContent);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setParsed(null);

    fetch(`/api/article?url=${encodeURIComponent(article.link)}&v=2`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Fetch failed');
        return (await res.json()) as ParsedArticleResponse;
      })
      .then((data) => {
        if (!cancelled) {
          setParsed(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setParsed({
            title: article.title,
            byline: null,
            siteName: article.sourceName,
            publishedTime: article.publishedAt,
            leadImage: article.imageUrl,
            excerpt: article.summary,
            blocks: [],
            url: article.link,
            fallbackOnly: true,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [article, savedContent]);

  useEffect(() => {
    if (!article) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && prevArticle && onNavigate) {
        onNavigate(prevArticle);
      } else if (e.key === 'ArrowRight' && nextArticle && onNavigate) {
        onNavigate(nextArticle);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [article, nextArticle, onClose, onNavigate, prevArticle]);

  useEffect(() => {
    const el = sheetRef.current;
    if (!article || !el) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (isClosingRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      latestDxRef.current = 0;
      touchStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
        locked: 'none',
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const start = touchStartRef.current;
      if (!start || isClosingRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;

      if (start.locked === 'none') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (dx >= 10 && dx >= Math.abs(dy) * 0.8) {
          start.locked = 'horizontal';
          setIsSwiping(true);
        } else {
          start.locked = 'vertical';
          return;
        }
      }

      if (start.locked === 'horizontal') {
        if (e.cancelable) {
          e.preventDefault();
        }
        const offset = Math.max(0, dx);
        latestDxRef.current = offset;
        setSwipeOffsetX(offset);
      }
    };

    const finishSwipe = (e: TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || start.locked !== 'horizontal') {
        latestDxRef.current = 0;
        setIsSwiping(false);
        setSwipeOffsetX(0);
        return;
      }

      const endTouch = e.changedTouches?.[0];
      const finalDx = endTouch ? Math.max(0, endTouch.clientX - start.x) : latestDxRef.current;
      const elapsed = Math.max(1, Date.now() - start.time);
      const velocity = finalDx / elapsed;
      const threshold = Math.min(100, window.innerWidth * 0.25);
      const shouldClose = finalDx >= threshold || (finalDx >= 45 && velocity >= 0.35);

      setIsSwiping(false);

      if (shouldClose) {
        const reducedMotion =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reducedMotion) {
          latestDxRef.current = 0;
          setSwipeOffsetX(0);
          onCloseRef.current();
          return;
        }
        isClosingRef.current = true;
        setIsClosingBySwipe(true);
        setSwipeOffsetX(window.innerWidth);
        closeTimerRef.current = window.setTimeout(() => {
          isClosingRef.current = false;
          latestDxRef.current = 0;
          setIsClosingBySwipe(false);
          setSwipeOffsetX(0);
          onCloseRef.current();
        }, 160);
      } else {
        latestDxRef.current = 0;
        setSwipeOffsetX(0);
      }
    };

    el.addEventListener('touchstart', handleTouchStart, {passive: true});
    el.addEventListener('touchmove', handleTouchMove, {passive: false});
    el.addEventListener('touchend', finishSwipe, {passive: true});
    el.addEventListener('touchcancel', finishSwipe, {passive: true});

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', finishSwipe);
      el.removeEventListener('touchcancel', finishSwipe);
    };
  }, [article]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const estimatedMinutes = useMemo(() => {
    if (!parsed || parsed.blocks.length === 0) return null;
    const words = parsed.blocks.reduce((sum, b) => {
      const count = b.text.trim().split(/\s+/).filter(Boolean).length;
      return sum + count;
    }, 0);
    return Math.max(1, Math.round(words / 200));
  }, [parsed]);

  if (!article) return null;

  const displayImage = (!imgFailed && (article.imageUrl || parsed?.leadImage)) || null;
  const displayTitle = convertSerbianScript(
    cleanDecodedText(parsed?.title || article.title),
    scriptMode,
  );
  const displayByline = parsed?.byline
    ? convertSerbianScript(cleanDecodedText(parsed.byline), scriptMode)
    : null;
  const displaySummary = article.summary
    ? convertSerbianScript(cleanDecodedText(article.summary), scriptMode)
    : '';
  const displaySourceShort = convertSerbianScript(article.sourceShortName, scriptMode);
  const displaySourceName = convertSerbianScript(article.sourceName, scriptMode);
  const displayRelTime = convertSerbianScript(
    formatSerbianRelativeTime(article.publishedTimestamp),
    scriptMode,
  );
  const readingTimeLabel = estimatedMinutes
    ? convertSerbianScript(`~${estimatedMinutes} min čitanja`, scriptMode)
    : null;
  const safeStep = Math.min(Math.max(fontStep, 0), FONT_SIZES.length - 1);
  const activeFont = FONT_SIZES[safeStep];
  const textSizeClass = activeFont.body;

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: displayTitle,
          url: article.link,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(article.link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Ignore cancelled share
    }
  };

  const backdropOpacity =
    swipeOffsetX > 0 && typeof window !== 'undefined'
      ? Math.max(0.1, 1 - swipeOffsetX / Math.max(320, window.innerWidth))
      : 1;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Čist režim čitanja"
    >
      <div
        aria-hidden="true"
        style={{opacity: backdropOpacity}}
        className={`absolute inset-0 bg-black/75 ${
          isSwiping ? '' : 'transition-opacity duration-200'
        }`}
      />

      {swipeOffsetX > 18 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-[#161616]/95 border border-white/15 flex items-center justify-center text-[#FF7A00] shadow-lg"
        >
          <ArrowLeft className="w-5 h-5" />
        </div>
      )}

      <div
        ref={sheetRef}
        style={{
          transform: swipeOffsetX > 0 ? `translate3d(${swipeOffsetX}px, 0, 0)` : undefined,
        }}
        className={`relative z-20 h-full w-full bg-black overflow-y-auto overscroll-y-contain ${
          swipeOffsetX > 0 ? 'shadow-2xl border-l border-white/10' : ''
        } ${
          isSwiping
            ? 'transition-none'
            : 'transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]'
        }`}
      >
        <header className="sticky top-0 z-20 h-14 bg-black/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-3xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-2.5 -ml-2 inline-flex items-center gap-2 rounded-lg text-neutral-200 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span className="text-sm font-medium">Nazad</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFontStep((s) => Math.max(0, s - 1))}
              disabled={safeStep === 0}
              aria-label="Smanji veličinu teksta"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-neutral-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono-tabular text-neutral-400 px-1 min-w-[34px] text-center">
              {activeFont.px}
            </span>
            <button
              type="button"
              onClick={() => setFontStep((s) => Math.min(FONT_SIZES.length - 1, s + 1))}
              disabled={safeStep === FONT_SIZES.length - 1}
              aria-label="Povećaj veličinu teksta"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-neutral-300 hover:text-white hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(article, parsed)}
              aria-label={isSaved ? 'Ukloni iz sačuvanih' : 'Sačuvaj za offline čitanje'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-neutral-300 hover:text-[#FF7A00] hover:bg-white/5"
            >
              <Bookmark
                className={`w-4 h-4 ${isSaved ? 'fill-[#FF7A00] text-[#FF7A00]' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Podeli vest"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-neutral-300 hover:text-white hover:bg-white/5"
            >
              <Share2 className="w-4 h-4" />
            </button>

            <a
              href={article.link}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 min-h-[40px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#161616] border border-white/10 text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Original</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      {copied && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 rounded-lg bg-[#FF7A00] px-3 py-1.5 text-xs font-semibold text-black">
          Link kopiran
        </div>
      )}

      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 pb-20">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold tracking-wider text-[#FF7A00]">
            {displaySourceShort}
          </span>
          <span className="text-neutral-600" aria-hidden="true">
            ·
          </span>
          <span className="text-neutral-400">{displaySourceName}</span>
          <span className="text-neutral-600" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-tabular text-neutral-400">
            {displayRelTime}
          </span>
        </div>

        <h1 className={`mt-3 font-display ${activeFont.h1} font-bold leading-tight text-white [text-wrap:balance]`}>
          {displayTitle}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-neutral-400">
          {displayByline && <span>{displayByline}</span>}
          {displayByline && (
            <span className="text-neutral-600" aria-hidden="true">
              ·
            </span>
          )}
          <time dateTime={article.publishedAt}>
            {formatExactDateTime(article.publishedTimestamp)}
          </time>
          {readingTimeLabel && (
            <>
              <span className="text-neutral-600" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-neutral-300 font-mono-tabular">
                <Clock className="w-3.5 h-3.5 text-[#FF7A00]" />
                {readingTimeLabel}
              </span>
            </>
          )}
        </div>

        {displayImage && (
          <div className="mt-6 overflow-hidden rounded-2xl bg-[#161616] border border-white/[0.08]">
            <img
              src={displayImage}
              alt={displayTitle}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full max-h-[440px] object-cover"
            />
          </div>
        )}

        <div className="mt-7 space-y-5">
          {loading ? (
            <div className="space-y-4 animate-pulse" aria-busy="true">
              <div className="h-4 bg-[#1E1E1E] rounded w-full" />
              <div className="h-4 bg-[#1E1E1E] rounded w-11/12" />
              <div className="h-4 bg-[#1E1E1E] rounded w-4/5" />
              <div className="h-4 bg-[#1E1E1E] rounded w-full mt-6" />
              <div className="h-4 bg-[#1E1E1E] rounded w-10/12" />
            </div>
          ) : parsed && parsed.blocks.length > 0 ? (
            parsed.blocks.map((block, idx) => {
              const blockText = convertSerbianScript(cleanDecodedText(block.text), scriptMode);
              if (block.type === 'h2') {
                return (
                  <h2
                    key={idx}
                    className={`font-display ${activeFont.h2} font-bold text-white pt-3`}
                  >
                    {blockText}
                  </h2>
                );
              }
              if (block.type === 'h3') {
                return (
                  <h3
                    key={idx}
                    className={`font-display ${activeFont.h3} font-bold text-neutral-100 pt-2`}
                  >
                    {blockText}
                  </h3>
                );
              }
              if (block.type === 'blockquote') {
                return (
                  <blockquote
                    key={idx}
                    className={`rounded-xl bg-[#161616] border border-white/[0.08] p-4 italic text-neutral-300 ${textSizeClass}`}
                  >
                    {blockText}
                  </blockquote>
                );
              }
              if (block.type === 'li') {
                return (
                  <p key={idx} className={`${textSizeClass} text-neutral-200 pl-4`}>
                    • {blockText}
                  </p>
                );
              }
              return (
                <p key={idx} className={`${textSizeClass} text-neutral-200`}>
                  {blockText}
                </p>
              );
            })
          ) : (
            <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-5 space-y-4">
              {displaySummary && (
                <p className={`${textSizeClass} text-neutral-200`}>{displaySummary}</p>
              )}
              <p className="text-sm text-neutral-400">
                Ovaj portal ne dozvoljava kompletan prikaz teksta van svog sajta. Možeš pročitati ceo članak direktno na portalu.
              </p>
              <a
                href={article.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold hover:bg-[#ff8c1a] transition-colors"
              >
                Otvori na {displaySourceName}
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>

        {!loading && parsed && parsed.blocks.length > 0 && (
          <div className="mt-10 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-neutral-500">
              Izvor: {displaySourceName} · Čist prikaz članka
            </p>
            <a
              href={article.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#161616] border border-white/10 text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 transition-colors"
            >
              Pročitaj na sajtu {displaySourceShort}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {onNavigate && (prevArticle || nextArticle) && (
          <nav
            aria-label="Navigacija između vesti"
            className="mt-6 pt-6 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {prevArticle ? (
              <button
                type="button"
                onClick={() => onNavigate(prevArticle)}
                className="group rounded-2xl bg-[#141414] border border-white/[0.08] hover:border-[#FF7A00]/45 p-3.5 text-left transition-colors min-w-0"
              >
                <div className="flex items-center gap-1 text-xs font-medium text-neutral-400 group-hover:text-[#FF7A00]">
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>{convertSerbianScript('Prethodna vest', scriptMode)}</span>
                  <span className="text-neutral-600">·</span>
                  <span className="text-[#FF7A00] truncate">
                    {convertSerbianScript(prevArticle.sourceShortName, scriptMode)}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-neutral-200 group-hover:text-white line-clamp-2 leading-snug">
                  {convertSerbianScript(cleanDecodedText(prevArticle.title), scriptMode)}
                </p>
              </button>
            ) : (
              <div className="hidden sm:block" />
            )}

            {nextArticle && (
              <button
                type="button"
                onClick={() => onNavigate(nextArticle)}
                className="group rounded-2xl bg-[#141414] border border-white/[0.08] hover:border-[#FF7A00]/45 p-3.5 text-left sm:text-right transition-colors min-w-0"
              >
                <div className="flex items-center sm:justify-end gap-1 text-xs font-medium text-neutral-400 group-hover:text-[#FF7A00]">
                  <span className="text-[#FF7A00] truncate">
                    {convertSerbianScript(nextArticle.sourceShortName, scriptMode)}
                  </span>
                  <span className="text-neutral-600">·</span>
                  <span>{convertSerbianScript('Sledeća vest', scriptMode)}</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </div>
                <p className="mt-1.5 text-sm font-semibold text-neutral-200 group-hover:text-white line-clamp-2 leading-snug">
                  {convertSerbianScript(cleanDecodedText(nextArticle.title), scriptMode)}
                </p>
              </button>
            )}
          </nav>
        )}
      </main>
      </div>
    </div>
  );
}
