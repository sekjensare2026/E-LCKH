import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  pendingCount?: number;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ pendingCount = 0 }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 left-4 right-4 z-40 mx-auto flex max-w-md items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 shadow-md md:bottom-5 md:left-5 md:right-auto"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
      <span>
        {pendingCount > 0
          ? `Mode Offline — ${pendingCount} perubahan menunggu sinkronisasi otomatis saat kembali online.`
          : 'Mode Offline — Catatan tersimpan aman di perangkat dan akan disinkronkan otomatis saat online.'}
      </span>
    </div>
  );
};
