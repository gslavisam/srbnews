import {Bookmark, ChevronDown, ChevronUp, Newspaper} from 'lucide-react';
import {useEffect, useState} from 'react';
import {cleanDecodedText} from '../shared/htmlEntities';
import {convertSerbianScript, type SerbianScriptMode} from '../shared/serbianScript';
import type {NewsArticle} from '../shared/types';
import {formatSerbianRelativeTime} from '../utils/time';

interface NewsCardProps {
  article: NewsArticle;
  onOpen: (article: NewsArticle) => void;
  isSaved: boolean;
  onToggleSave: (article: NewsArticle) => void;
  isRead?: boolean;
  scriptMode?: SerbianScriptMode;
  relatedArticles?: NewsArticle[];
  featured?: boolean;
  priority?: boolean;
  rank?: number;
}

function formatSourceCountWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'izvor';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'izvora';
  return 'izvora';
}

export function NewsCard({
  article,
  onOpen,
  isSaved,
  onToggleSave,
  isRead = false,
  scriptMode = 'original',
  relatedArticles = [],
  featured = false,
  priority = false,
  rank,
}: NewsCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [showAllRelated, setShowAllRelated] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
    setShowAllRelated(false);
  }, [article.id]);

  const showImage = Boolean(article.imageUrl) && !imgFailed;
  const relTime = convertSerbianScript(
    formatSerbianRelativeTime(article.publishedTimestamp),
    scriptMode,
  );
  const displayTitle = convertSerbianScript(cleanDecodedText(article.title), scriptMode);
  const displaySummary = convertSerbianScript(cleanDecodedText(article.summary), scriptMode);
  const displaySourceShort = convertSerbianScript(article.sourceShortName, scriptMode);
  const displaySourceName = convertSerbianScript(article.sourceName, scriptMode);
  const displayCategory = convertSerbianScript(article.category, scriptMode);
  const readBadgeText = convertSerbianScript('Pročitano', scriptMode);
  const readArticleText = convertSerbianScript('Čitaj članak →', scriptMode);

  const visibleRelated = relatedArticles.slice(0, 3);
  const extraRelatedCount = Math.max(0, relatedArticles.length - 3);
  const relatedPrefix = convertSerbianScript(
    `Još ${relatedArticles.length} ${formatSourceCountWord(relatedArticles.length)}:`,
    scriptMode,
  );

  const renderRelatedCluster = () => {
    if (relatedArticles.length === 0) return null;

    return (
      <div className="mt-3 pt-2.5 border-t border-white/[0.06] text-[13px] leading-snug text-neutral-400">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="text-neutral-500">{relatedPrefix}</span>
          {visibleRelated.map((rel, idx) => (
            <span key={rel.id} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <span className="text-neutral-600" aria-hidden="true">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={() => onOpen(rel)}
                className="font-medium text-neutral-300 hover:text-[#FF7A00] transition-colors py-0.5 focus-visible:outline-none focus-visible:text-[#FF7A00]"
              >
                {convertSerbianScript(rel.sourceShortName, scriptMode)}
              </button>
            </span>
          ))}
          {extraRelatedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllRelated((v) => !v)}
              aria-expanded={showAllRelated}
              className="inline-flex items-center gap-0.5 text-neutral-400 hover:text-white transition-colors ml-1 py-0.5"
            >
              <span>
                {showAllRelated
                  ? convertSerbianScript('Sakrij', scriptMode)
                  : convertSerbianScript(`+ još ${extraRelatedCount}`, scriptMode)}
              </span>
              {showAllRelated ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {showAllRelated && (
          <div className="mt-2 space-y-1 border-t border-white/[0.04] pt-2">
            {relatedArticles.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onOpen(rel)}
                className="w-full text-left py-1 text-[13px] text-neutral-300 hover:text-[#FF7A00] transition-colors flex items-baseline gap-2 min-w-0"
              >
                <span className="font-semibold text-[#FF7A00] shrink-0">
                  {convertSerbianScript(rel.sourceShortName, scriptMode)}
                </span>
                <span className="text-neutral-600 shrink-0" aria-hidden="true">
                  ·
                </span>
                <span className="truncate">
                  {convertSerbianScript(cleanDecodedText(rel.title), scriptMode)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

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
                    imgLoaded
                      ? isRead
                        ? 'opacity-75 group-hover:opacity-100'
                        : 'opacity-100'
                      : 'opacity-0'
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/40" />
              </>
            ) : (
              <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#1C1C1C] via-[#121212] to-[#0A0A0A] p-6">
                <Newspaper className="w-8 h-8 text-[#FF7A00]/60" />
                <p className="font-display text-2xl font-bold text-white/15 tracking-tight select-none">
                  {displaySourceShort}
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
                    {displaySourceShort}
                  </span>
                  <span className="text-neutral-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-neutral-400 truncate">{displayCategory}</span>
                  {isRead && (
                    <>
                      <span className="text-neutral-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-neutral-500 text-[13px] whitespace-nowrap">
                        {readBadgeText}
                      </span>
                    </>
                  )}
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
                <h2
                  className={`font-display text-[28px] sm:text-[32px] font-bold leading-snug transition-colors [text-wrap:balance] ${
                    isRead
                      ? 'text-neutral-400 group-hover:text-[#FF7A00]'
                      : 'text-white group-hover:text-[#FF7A00]'
                  }`}
                >
                  {displayTitle}
                </h2>
              </button>

              {displaySummary && (
                <p
                  className={`mt-3 text-[21px] leading-relaxed line-clamp-3 ${
                    isRead ? 'text-neutral-500' : 'text-neutral-400'
                  }`}
                >
                  {displaySummary}
                </p>
              )}
            </div>

            <div>
              <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between text-[15px] text-neutral-400">
                <span className="truncate">{displaySourceName}</span>
                <button
                  type="button"
                  onClick={() => onOpen(article)}
                  className="font-medium text-neutral-200 hover:text-[#FF7A00] transition-colors whitespace-nowrap shrink-0 min-h-[36px] flex items-center"
                >
                  {readArticleText}
                </button>
              </div>
              {renderRelatedCluster()}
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
                imgLoaded
                  ? isRead
                    ? 'opacity-75 group-hover:opacity-100'
                    : 'opacity-100'
                  : 'opacity-0'
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/35" />
          </>
        ) : (
          <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#1C1C1C] via-[#121212] to-[#0B0B0B] p-4">
            <div className="flex justify-end">
              <Newspaper className="w-5 h-5 text-[#FF7A00]/50" />
            </div>
            <p
              className={`text-[18px] leading-relaxed line-clamp-3 ${
                isRead ? 'text-neutral-500' : 'text-neutral-400'
              }`}
            >
              {displaySummary || displaySourceName}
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
            <h3
              className={`font-display text-[25px] font-bold leading-snug transition-colors line-clamp-3 [text-wrap:balance] ${
                isRead
                  ? 'text-neutral-400 group-hover:text-[#FF7A00]'
                  : 'text-white group-hover:text-[#FF7A00]'
              }`}
            >
              {displayTitle}
            </h3>
          </button>

          {showImage && displaySummary && (
            <p
              className={`mt-2.5 text-[19px] leading-relaxed line-clamp-2 ${
                isRead ? 'text-neutral-500' : 'text-neutral-400'
              }`}
            >
              {displaySummary}
            </p>
          )}
        </div>

        <div>
          <div className="mt-3.5 pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[15px] min-w-0">
              {typeof rank === 'number' && (
                <span className="font-mono-tabular font-bold text-neutral-400">
                  {String(rank).padStart(2, '0')}.
                </span>
              )}
              <span className="font-semibold tracking-wider text-[#FF7A00] whitespace-nowrap">
                {displaySourceShort}
              </span>
              <span className="text-neutral-600" aria-hidden="true">
                ·
              </span>
              <span className="text-neutral-400 truncate">{displayCategory}</span>
              {isRead && (
                <>
                  <span className="text-neutral-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-neutral-500 text-[13px] whitespace-nowrap">
                    {readBadgeText}
                  </span>
                </>
              )}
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
          {renderRelatedCluster()}
        </div>
      </div>
    </article>
  );
}

