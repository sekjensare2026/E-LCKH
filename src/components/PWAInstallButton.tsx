import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
          Aplikasi E-LCKH sudah terpasang di perangkat ini dalam mode layar penuh.
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'header'
            ? 'inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#163A5F] transition-colors whitespace-nowrap'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Install Aplikasi</span>
      </button>
    );
  }

  if (variant === 'panel' || isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuideModal(true)}
          className={
            variant === 'header'
              ? 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0'
              : 'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap'
          }
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>{isIOS ? 'Cara Install iPhone/iPad' : 'Panduan Install Android'}</span>
        </button>

        {showGuideModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-base font-bold text-slate-900">
                  {isIOS ? 'Install E-LCKH di iPhone / iPad' : 'Install E-LCKH di Android'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Tutup panduan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {isIOS ? (
                <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
                  <li>
                    Buka aplikasi ini melalui browser <strong>Safari</strong>.
                  </li>
                  <li>
                    Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.
                  </li>
                  <li>
                    Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong> (Add to Home Screen).
                  </li>
                </ol>
              ) : (
                <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal pl-5">
                  <li>
                    Buka aplikasi ini menggunakan <strong>Google Chrome</strong> di HP Android.
                  </li>
                  <li>
                    Ketuk menu titik tiga (<strong>⋮</strong>) di pojok kanan atas Chrome.
                  </li>
                  <li>
                    Pilih <strong>Tambahkan ke Layar Utama</strong> atau <strong>Install Aplikasi</strong>.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#163A5F] transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
