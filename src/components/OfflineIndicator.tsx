import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:w-auto z-50 flex items-center gap-2.5 rounded-xl bg-[#1E1E1E] border border-[#FF7A00]/40 px-4 py-2.5 text-xs font-medium text-neutral-100 shadow-xl"
    >
      <WifiOff className="w-4 h-4 text-[#FF7A00] shrink-0" />
      <span>Offline režim — prikazuju se poslednje keširane vesti</span>
    </div>
  );
}
