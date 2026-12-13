import {Bookmark, Newspaper} from 'lucide-react';
import {useEffect, useState} from 'react';
import {cleanDecodedText} from '../shared/htmlEntities';
import type {NewsArticle} from '../shared/types';
import {formatSerbianRelativeTime} from '../utils/time';

interface NewsCardProps {
  article: NewsArticle;
  onOpen: (article: NewsArticle) => void;
  isSaved: boolean;
  onToggleSave: (article: NewsArticle) => void;
  featured?: boolean;
  priority?: boolean;
  rank?: number;
}

export function NewsCard({
  article,
  onOpen,
  isSaved,
  onToggleSave,
  featured = false,
  priority = false,
  rank,
}: NewsCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [article.id]);

  const showImage = Boolean(article.imageUrl) && !imgFailed;
  const relTime = formatSerbianRelativeTime(article.publishedTimestamp);
  const displayTitle = cleanDecodedText(article.title);
  const displaySummary = cleanDecodedText(article.summary);

  if (featured) {
    return (
      <article className="group relative overflow-hidden rounded-2xl bg-[#161616] border border-white/[0.08] transition-colors hover:border-white/20">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <button
            type="button"
            onClick={() => onOpen(article)}
            className="lg:col-span-7 relative aspect-[16/10] lg:aspect-auto lg:min-h-[340px] w-full overflow-hidden bg-[#101010] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00]"
          >
            {showImage ? (
              <>
                {!imgLoaded && (
                  <div className="absolute inset-0 bg-[#1B1B1B] animate-pulse" aria-hidden="true" />
                )}
                <img
                  src={article.imageUrl!}
                  alt={displayTitle}
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                  className={`h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.02] ${
                    imgLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/40" />
              </>
            ) : (
              <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#1C1C1C] via-[#121212] to-[#0A0A0A] p-6">
                <Newspaper className="w-8 h-8 text-[#FF7A00]/60" />
                <p className="font-display text-2xl font-bold text-white/15 tracking-tight select-none">
                  {article.sourceShortName}
                </p>
              </div>
            )}

            <span className="absolute top-3.5 left-3.5 rounded-md bg-black/75 backdrop-blur-sm px-2.5 py-1 text-[14px] font-mono-tabular font-medium text-white/95">
              {relTime}
            </span>
          </button>

          <div className="lg:col-span-5 flex flex-col justify-between p-5 sm:p-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[15px] min-w-0">
                  {typeof rank === 'number' && (
                    <span className="font-mono-tabular font-bold text-white/60">
                      {String(rank).padStart(2, '0')}.
                    </span>
                  )}
                  <span className="font-semibold tracking-wider text-[#FF7A00] whitespace-nowrap">
                    {article.sourceShortName}
                  </span>
                  <span className="text-neutral-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-neutral-400 truncate">{article.category}</span>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleSave(article)}
                  aria-label={isSaved ? 'Ukloni iz sačuvanih' : 'Sačuvaj za offline čitanje'}
                  className="min-h-[44px] min-w-[44px] -mr-2 -my-2 flex items-center justify-center rounded-lg text-neutral-400 hover:text-[#FF7A00] transition-colors"
                >
                  <Bookmark
                    className={`w-4 h-4 ${isSaved ? 'fill-[#FF7A00] text-[#FF7A00]' : ''}`}
                  />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onOpen(article)}
                className="mt-2.5 block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] rounded-sm"
              >
                <h2 className="font-display text-[28px] sm:text-[32px] font-bold leading-snug text-white group-hover:text-[#FF7A00] transition-colors [text-wrap:balance]">
                  {displayTitle}
                </h2>
              </button>

              {displaySummary && (
                <p className="mt-3 text-[21px] leading-relaxed text-neutral-400 line-clamp-3">
                  {displaySummary}
                </p>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between text-[15px] text-neutral-400">
              <span className="truncate">{article.sourceName}</span>
              <button
                type="button"
                onClick={() => onOpen(article)}
                className="font-medium text-neutral-200 hover:text-[#FF7A00] transition-colors whitespace-nowrap shrink-0 min-h-[36px] flex items-center"
              >
                Čitaj članak →
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl bg-[#161616] border border-white/[0.08] transition-colors hover:border-white/20">
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="relative aspect-[16/9] w-full overflow-hidden bg-[#101010] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00]"
      >
        {showImage ? (
          <>
            {!imgLoaded && (
              <div className="absolute inset-0 bg-[#1B1B1B] animate-pulse" aria-hidden="true" />
            )}
            <img
              src={article.imageUrl!}
              alt={displayTitle}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={priority ? 'high' : 'auto'}
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgFailed(true)}
              className={`h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.03] ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/35" />
          </>
        ) : (
          <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#1C1C1C] via-[#121212] to-[#0B0B0B] p-4">
            <div className="flex justify-end">
              <Newspaper className="w-5 h-5 text-[#FF7A00]/50" />
            </div>
            <p className="text-[18px] leading-relaxed text-neutral-400 line-clamp-3">
              {displaySummary || article.sourceName}
            </p>
          </div>
        )}

        <span className="absolute top-3 left-3 rounded-md bg-black/75 backdrop-blur-sm px-2 py-0.5 text-[14px] font-mono-tabular font-medium text-white/95">
          {relTime}
        </span>
      </button>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <button
            type="button"
            onClick={() => onOpen(article)}
            className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] rounded-sm"
          >
            <h3 className="font-display text-[25px] font-bold leading-snug text-white group-hover:text-[#FF7A00] transition-colors line-clamp-3 [text-wrap:balance]">
              {displayTitle}
            </h3>
          </button>

          {showImage && displaySummary && (
            <p className="mt-2.5 text-[19px] leading-relaxed text-neutral-400 line-clamp-2">
              {displaySummary}
            </p>
          )}
        </div>

        <div className="mt-3.5 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[15px] min-w-0">
            {typeof rank === 'number' && (
              <span className="font-mono-tabular font-bold text-neutral-400">
                {String(rank).padStart(2, '0')}.
              </span>
            )}
            <span className="font-semibold tracking-wider text-[#FF7A00] whitespace-nowrap">
              {article.sourceShortName}
            </span>
            <span className="text-neutral-600" aria-hidden="true">
              ·
            </span>
            <span className="text-neutral-400 truncate">{article.category}</span>
          </div>

          <button
            type="button"
            onClick={() => onToggleSave(article)}
            aria-label={isSaved ? 'Ukloni iz sačuvanih' : 'Sačuvaj članak'}
            className="min-h-[44px] min-w-[44px] -mr-2 -my-2 flex items-center justify-center rounded-lg text-neutral-400 hover:text-[#FF7A00] transition-colors shrink-0"
          >
            <Bookmark
              className={`w-4 h-4 ${isSaved ? 'fill-[#FF7A00] text-[#FF7A00]' : ''}`}
            />
          </button>
        </div>
      </div>
    </article>
  );
}
