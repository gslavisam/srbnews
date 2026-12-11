import {
  ArrowLeft,
  Bookmark,
  ExternalLink,
  Minus,
  Plus,
  Share2,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {useLocalStorage} from '../hooks/useLocalStorage';
import type {NewsArticle, ParsedArticleResponse} from '../shared/types';
import {formatExactDateTime, formatSerbianRelativeTime} from '../utils/time';

interface ReaderModalProps {
  article: NewsArticle | null;
  onClose: () => void;
  isSaved: boolean;
  onToggleSave: (article: NewsArticle, parsed?: ParsedArticleResponse | null) => void;
  savedContent?: ParsedArticleResponse | null;
}

const FONT_SIZES = [
  {
    px: 17,
    body: 'text-[17px] leading-[1.68]',
    h1: 'text-2xl sm:text-4xl',
    h2: 'text-xl sm:text-2xl',
    h3: 'text-lg',
  },
  {
    px: 20,
    body: 'text-[20px] leading-[1.7]',
    h1: 'text-[26px] sm:text-4xl',
    h2: 'text-[22px] sm:text-[26px]',
    h3: 'text-[19px]',
  },
  {
    px: 22,
    body: 'text-[22px] leading-[1.68]',
    h1: 'text-[28px] sm:text-[40px]',
    h2: 'text-[24px] sm:text-[28px]',
    h3: 'text-[21px]',
  },
  {
    px: 25,
    body: 'text-[25px] leading-[1.64]',
    h1: 'text-[30px] sm:text-[42px]',
    h2: 'text-[26px] sm:text-[30px]',
    h3: 'text-[23px]',
  },
  {
    px: 28,
    body: 'text-[28px] leading-[1.6]',
    h1: 'text-[32px] sm:text-[44px]',
    h2: 'text-[28px] sm:text-[32px]',
    h3: 'text-[25px]',
  },
  {
    px: 31,
    body: 'text-[31px] leading-[1.58]',
    h1: 'text-[34px] sm:text-[46px]',
    h2: 'text-[30px] sm:text-[34px]',
    h3: 'text-[27px]',
  },
] as const;

export function ReaderModal({
  article,
  onClose,
  isSaved,
  onToggleSave,
  savedContent,
}: ReaderModalProps) {
  const [fontStep, setFontStep] = useLocalStorage<number>('novine_srb_reader_font_step', 1);
  const [parsed, setParsed] = useState<ParsedArticleResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!article) {
      setParsed(null);
      return;
    }

    setImgFailed(false);
    setCopied(false);

    if (savedContent && savedContent.blocks.length > 0) {
      setParsed(savedContent);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setParsed(null);

    fetch(`/api/article?url=${encodeURIComponent(article.link)}`)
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
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [article, onClose]);

  if (!article) return null;

  const displayImage = (!imgFailed && (parsed?.leadImage || article.imageUrl)) || null;
  const displayTitle = parsed?.title || article.title;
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Čist režim čitanja"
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
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold tracking-wider text-[#FF7A00]">
            {article.sourceShortName}
          </span>
          <span className="text-neutral-600" aria-hidden="true">
            ·
          </span>
          <span className="text-neutral-400">{article.sourceName}</span>
          <span className="text-neutral-600" aria-hidden="true">
            ·
          </span>
          <span className="font-mono-tabular text-neutral-400">
            {formatSerbianRelativeTime(article.publishedTimestamp)}
          </span>
        </div>

        <h1 className={`mt-3 font-display ${activeFont.h1} font-bold leading-tight text-white [text-wrap:balance]`}>
          {displayTitle}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
          {parsed?.byline && <span>{parsed.byline}</span>}
          {parsed?.byline && (
            <span className="text-neutral-600" aria-hidden="true">
              ·
            </span>
          )}
          <time dateTime={article.publishedAt}>
            {formatExactDateTime(article.publishedTimestamp)}
          </time>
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
              if (block.type === 'h2') {
                return (
                  <h2
                    key={idx}
                    className={`font-display ${activeFont.h2} font-bold text-white pt-3`}
                  >
                    {block.text}
                  </h2>
                );
              }
              if (block.type === 'h3') {
                return (
                  <h3
                    key={idx}
                    className={`font-display ${activeFont.h3} font-bold text-neutral-100 pt-2`}
                  >
                    {block.text}
                  </h3>
                );
              }
              if (block.type === 'blockquote') {
                return (
                  <blockquote
                    key={idx}
                    className={`rounded-xl bg-[#161616] border border-white/[0.08] p-4 italic text-neutral-300 ${textSizeClass}`}
                  >
                    {block.text}
                  </blockquote>
                );
              }
              if (block.type === 'li') {
                return (
                  <p key={idx} className={`${textSizeClass} text-neutral-200 pl-4`}>
                    • {block.text}
                  </p>
                );
              }
              return (
                <p key={idx} className={`${textSizeClass} text-neutral-200`}>
                  {block.text}
                </p>
              );
            })
          ) : (
            <div className="rounded-2xl bg-[#161616] border border-white/[0.08] p-5 space-y-4">
              {article.summary && (
                <p className={`${textSizeClass} text-neutral-200`}>{article.summary}</p>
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
                Otvori na {article.sourceName}
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>

        {!loading && parsed && parsed.blocks.length > 0 && (
          <div className="mt-10 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-neutral-500">
              Izvor: {article.sourceName} · Čist prikaz članka
            </p>
            <a
              href={article.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#161616] border border-white/10 text-xs font-medium text-neutral-200 hover:text-white hover:border-white/25 transition-colors"
            >
              Pročitaj na sajtu {article.sourceShortName}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </main>
    </div>
  );
}
