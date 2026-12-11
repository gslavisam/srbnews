import {Download, Share, Smartphone, X} from 'lucide-react';
import {useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({compact = false}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Instaliraj Serbian News aplikaciju"
        className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] ${
          isInstallable
            ? 'bg-[#FF7A00] text-black hover:bg-[#ff8c1a] min-h-[40px] px-3.5 text-xs font-semibold'
            : 'border border-white/15 bg-[#161616] text-neutral-200 hover:bg-[#222222] min-h-[40px] px-3 text-xs'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'Instaliraj' : 'Dodaj na ekran'}
        </span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#161616] border border-white/10 p-6 pb-8 sm:pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-5 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-black border border-white/10 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-[#FF7A00]" />
                </div>
                <div>
                  <h3 id="pwa-guide-title" className="font-display text-lg font-bold text-white">
                    Instaliraj Serbian News
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Ikonica na početnom ekranu bez prodavnice
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Zatvori uputstvo"
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-3 text-sm text-neutral-300">
                <li className="flex items-start gap-3">
                  <span className="font-mono-tabular text-xs font-semibold text-[#FF7A00] mt-0.5">
                    01.
                  </span>
                  <span>
                    Dodirnite dugme <strong className="text-white inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline" /></strong> u donjoj traci Safari pregledača.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-tabular text-xs font-semibold text-[#FF7A00] mt-0.5">
                    02.
                  </span>
                  <span>
                    Izaberite <strong className="text-white">Add to Home Screen</strong> i potvrdite dodavanje.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-5 space-y-3 text-sm text-neutral-300">
                <li className="flex items-start gap-3">
                  <span className="font-mono-tabular text-xs font-semibold text-[#FF7A00] mt-0.5">
                    01.
                  </span>
                  <span>
                    U Chrome pregledaču na telefonu otvorite meni u gornjem desnom uglu (tri tačke).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono-tabular text-xs font-semibold text-[#FF7A00] mt-0.5">
                    02.
                  </span>
                  <span>
                    Dodirnite <strong className="text-white">Dodaj na početni ekran</strong> ili <strong className="text-white">Instaliraj aplikaciju</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-6 w-full h-11 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold hover:bg-[#ff8c1a] transition-colors"
            >
              Razumem
            </button>
          </div>
        </div>
      )}
    </>
  );
}
