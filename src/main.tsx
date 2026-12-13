import {Component, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{children: ReactNode}, ErrorBoundaryState> {
  state: ErrorBoundaryState = {hasError: false};

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {hasError: true};
  }

  private handleResetAndReload = async () => {
    try {
      window.localStorage.removeItem('novine_srb_feed_store_v2');
      window.localStorage.removeItem('novine_srb_feed_store_v3');
      window.localStorage.removeItem('novine_srb_feed_store_v4');
      window.localStorage.removeItem('novine_srb_feed_store_v5');
      window.localStorage.removeItem('novine_srb_saved_v1');
      window.localStorage.removeItem('novine_srb_read_v1');
      window.localStorage.removeItem('novine_srb_script_v1');
      window.localStorage.removeItem('novine_srb_read_filter_v1');
      window.localStorage.removeItem('novine_srb_cluster_v1');
      window.localStorage.removeItem('novine_srb_reader_font_step');
    } catch {
      // Ignore storage errors
    }

    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const names = await window.caches.keys();
        await Promise.all(names.map((name) => window.caches.delete(name)));
      }
    } catch {
      // Ignore cleanup errors
    }

    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl bg-[#161616] border border-white/10 p-6 text-center space-y-4">
            <h1 className="font-display text-xl font-bold text-white">Serbian News</h1>
            <p className="text-sm text-neutral-300 leading-relaxed">
              Došlo je do greške pri učitavanju aplikacije na uređaju. Dodirni dugme ispod da očistiš keš i ponovo pokreneš aplikaciju.
            </p>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="w-full h-11 rounded-xl bg-[#FF7A00] text-black text-sm font-semibold hover:bg-[#ff8c1a] transition-colors"
            >
              Očisti keš i učitaj ponovo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    try {
      const key = 'sn_chunk_reload_once';
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });

  if (import.meta.env.DEV && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          void reg.unregister();
        }
      })
      .catch(() => {});
  } else if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
    try {
      registerSW({
        immediate: true,
        onRegisterError() {
          // Ignore service worker registration errors in restricted mobile WebViews
        },
      });
    } catch {
      // Ignore service worker registration failures
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
