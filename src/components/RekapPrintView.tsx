import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileDown,
  Printer,
  X,
} from 'lucide-react';
import { EmployeeProfile, LckhEntry } from '../types/lckh';
import {
  formatMonthlyTabName,
  formatTanggalIndonesia,
  formatTanggalSingkat,
  getLeftSignerTitle,
  getSignatureDateFormatted,
  shiftMonthKey,
} from '../utils/formatters';
import { downloadLckhPdf, openStandalonePrintWindow } from '../utils/pdfExport';

interface RekapPrintViewProps {
  profile: EmployeeProfile;
  entries: LckhEntry[];
  selectedMonthKey: string;
  onChangeMonth: (nextMonthKey: string) => void;
  onBackToInput: () => void;
}

export const RekapPrintView: React.FC<RekapPrintViewProps> = ({
  profile,
  entries,
  selectedMonthKey,
  onChangeMonth,
  onBackToInput,
}) => {
  const [customPrintDate, setCustomPrintDate] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [printStatus, setPrintStatus] = useState<{
    type: 'info' | 'warning' | 'success';
    text: string;
    showPdfAction?: boolean;
  } | null>(null);

  const monthlyEntries = useMemo(() => {
    return entries
      .filter((e) => e.tanggal.startsWith(selectedMonthKey))
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
        return a.createdAt.localeCompare(b.createdAt);
      });
  }, [entries, selectedMonthKey]);

  const monthLabel = formatMonthlyTabName(selectedMonthKey);
  const signatureDateText = customPrintDate
    ? formatTanggalIndonesia(customPrintDate, false)
    : getSignatureDateFormatted(selectedMonthKey);
  const leftSignerTitle = getLeftSignerTitle(profile);

  const handleOpenFallbackPrintTab = () => {
    const opened = openStandalonePrintWindow(
      profile,
      monthlyEntries,
      monthLabel,
      signatureDateText
    );
    if (!opened) {
      setPrintStatus({
        type: 'warning',
        text: 'Pop-up tab cetak diblokir oleh browser Anda. Izinkan pop-up untuk situs ini atau gunakan tombol "Unduh PDF" untuk langsung menyimpan file PDF resmi LCKH.',
        showPdfAction: true,
      });
      return false;
    }
    setPrintStatus({
      type: 'info',
      text: 'Tampilan cetak mandiri telah dibuka di tab baru. Jika dialog cetak tidak muncul otomatis, tekan tombol "Cetak / Simpan PDF" di tab tersebut atau gunakan "Unduh PDF".',
    });
    return true;
  };

  const handlePrint = () => {
    setPrintStatus(null);

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    if (inIframe) {
      handleOpenFallbackPrintTab();
      return;
    }

    let didTriggerNativePrint = false;
    const onBeforePrint = () => {
      didTriggerNativePrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    try {
      window.print();
    } catch {
      window.removeEventListener('beforeprint', onBeforePrint);
      handleOpenFallbackPrintTab();
      return;
    }

    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didTriggerNativePrint) {
        handleOpenFallbackPrintTab();
      }
    }, 350);
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    setPrintStatus(null);
    try {
      await downloadLckhPdf(profile, monthlyEntries, monthLabel, signatureDateText);
      setPrintStatus({
        type: 'success',
        text: `File PDF resmi "LCKH_${monthLabel.replace(/\s+/g, '_')}.pdf" berhasil dibuat dan diunduh.`,
      });
    } catch {
      setPrintStatus({
        type: 'warning',
        text: 'Gagal membuat file PDF langsung. Silakan coba cetak melalui tombol "Buka Tab Cetak".',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadCsv = () => {
    const header = [
      'No',
      'Hari / Tanggal',
      'Uraian Kegiatan / Tugas',
      'Output / Hasil Kerja',
      'Volume',
      'Satuan',
      'Keterangan',
    ];
    const lines = [
      header.join(','),
      ...monthlyEntries.map((item, idx) =>
        [
          idx + 1,
          `"${formatTanggalSingkat(item.tanggal).replace(/"/g, '""')}"`,
          `"${item.uraian.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
          `"${(item.output ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
          item.volume,
          `"${item.satuan.replace(/"/g, '""')}"`,
          `"${(item.keterangan ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `LCKH_${monthLabel.replace(/\s+/g, '_')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Print Control Toolbar (Hidden on Print) */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBackToInput}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>

            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => onChangeMonth(shiftMonthKey(selectedMonthKey, -1))}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-white transition-colors"
                aria-label="Bulan sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[130px] px-2 text-center text-sm font-bold text-slate-900">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => onChangeMonth(shiftMonthKey(selectedMonthKey, 1))}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-white transition-colors"
                aria-label="Bulan berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <span className="whitespace-nowrap">Tanggal TTD:</span>
              <input
                type="date"
                value={customPrintDate}
                onChange={(e) => setCustomPrintDate(e.target.value)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0F2942] focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={monthlyEntries.length === 0}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Unduh CSV</span>
            </button>

            <button
              type="button"
              onClick={handleOpenFallbackPrintTab}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Tab Cetak</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0D7A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A624C] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <FileDown className="h-4 w-4" />
              <span>{isExportingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white hover:bg-[#163A5F] transition-colors whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              <span>Cetak / Simpan PDF</span>
            </button>
          </div>
        </div>

        {printStatus && (
          <div
            role="alert"
            className={`mt-3.5 flex flex-col gap-2.5 rounded-xl border px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
              printStatus.type === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : printStatus.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-slate-200 bg-slate-50 text-slate-800'
            }`}
          >
            <div className="flex items-start gap-2">
              {printStatus.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D7A5F]" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              )}
              <span className="leading-relaxed font-medium">{printStatus.text}</span>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              {printStatus.showPdfAction && (
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isExportingPdf}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0D7A5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0A624C] whitespace-nowrap"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>{isExportingPdf ? 'Membuat...' : 'Unduh PDF Sekarang'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPrintStatus(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-black/5"
                aria-label="Tutup pesan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable wrapper on narrow phones so A4 official document keeps authentic layout */}
      <div className="print-scroll-wrapper overflow-x-auto pb-4">
        <div className="print-container mx-auto min-w-[680px] max-w-[820px] rounded-2xl border border-slate-200 bg-white p-8 shadow-xs sm:p-10 text-slate-900">
          {/* Kop Instansi Resmi dengan Logo Kemenag di Sisi Kiri */}
          <div className="grid grid-cols-[72px_1fr_72px] items-center gap-4 border-b-[3px] border-double border-slate-900 pb-3.5">
            <div className="flex items-center justify-center">
              <img
                src="/assets/aistudio/Kementerian_Agama_new_logo__2__f9b3eec1.png"
                alt="Logo Kementerian Agama Republik Indonesia"
                referrerPolicy="no-referrer"
                className="h-[70px] w-[70px] object-contain"
              />
            </div>
            <div className="text-center leading-tight">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-800">
                KEMENTERIAN AGAMA REPUBLIK INDONESIA
              </p>
              <p className="mt-0.5 text-[15px] font-bold uppercase tracking-wide text-slate-950">
                KANTOR KEMENTERIAN AGAMA KABUPATEN ENDE
              </p>
              <p className="mt-1 text-[11px] font-medium leading-snug text-slate-700">
                Jln. Melati Ende Telp/Fax. (0381) 21538 Email : kabende@kemenag.go.id
              </p>
            </div>
            <div aria-hidden="true" />
          </div>

          {/* Judul Dokumen LCKH */}
          <div className="mt-4 text-center">
            <h1 className="text-base font-bold uppercase tracking-wide text-slate-950">
              LAPORAN CAPAIAN KINERJA HARIAN (LCKH)
            </h1>
            <p className="mt-0.5 text-sm font-semibold text-slate-800">
              BULAN : {monthLabel.toUpperCase()}
            </p>
          </div>

          {/* Identitas Pegawai Block */}
          <div className="mt-5 grid grid-cols-1 gap-1.5 text-[13px] leading-snug">
            <div className="grid grid-cols-[170px_12px_1fr]">
              <span className="font-medium text-slate-700">Nama</span>
              <span>:</span>
              <span className="font-semibold text-slate-950">{profile.nama || '........................................'}</span>
            </div>
            <div className="grid grid-cols-[170px_12px_1fr]">
              <span className="font-medium text-slate-700">NIP</span>
              <span>:</span>
              <span className="font-mono tabular-nums text-slate-900">
                {profile.nip || '........................................'}
              </span>
            </div>
            <div className="grid grid-cols-[170px_12px_1fr]">
              <span className="font-medium text-slate-700">Pangkat / Gol. Ruang</span>
              <span>:</span>
              <span className="text-slate-900">{profile.pangkatGol || '........................................'}</span>
            </div>
            <div className="grid grid-cols-[170px_12px_1fr]">
              <span className="font-medium text-slate-700">Jabatan</span>
              <span>:</span>
              <span className="text-slate-900">{profile.jabatan || '........................................'}</span>
            </div>
            {profile.unitKerja?.trim() && (
              <div className="grid grid-cols-[170px_12px_1fr]">
                <span className="font-medium text-slate-700">Unit Kerja</span>
                <span>:</span>
                <span className="text-slate-900">{profile.unitKerja}</span>
              </div>
            )}
          </div>

          {/* Tabel Kegiatan Resmi */}
          <div className="mt-5">
            <table className="print-table w-full border-collapse border border-slate-800 text-[12.5px]">
              <thead>
                <tr className="bg-slate-100 text-slate-950">
                  <th className="w-10 border border-slate-800 px-2 py-2.5 text-center font-bold">
                    No.
                  </th>
                  <th className="w-32 border border-slate-800 px-2 py-2.5 text-left font-bold">
                    Hari / Tanggal
                  </th>
                  <th className="border border-slate-800 px-2.5 py-2.5 text-left font-bold">
                    Uraian Kegiatan / Tugas
                  </th>
                  <th className="w-44 border border-slate-800 px-2.5 py-2.5 text-left font-bold">
                    Output / Hasil Kerja
                  </th>
                  <th className="w-16 border border-slate-800 px-2 py-2.5 text-center font-bold">
                    Volume
                  </th>
                  <th className="w-20 border border-slate-800 px-2 py-2.5 text-left font-bold">
                    Satuan
                  </th>
                  <th className="w-28 border border-slate-800 px-2 py-2.5 text-left font-bold">
                    Keterangan
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthlyEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-slate-800 px-4 py-8 text-center text-sm text-slate-500"
                    >
                      Belum ada catatan kegiatan pada bulan {monthLabel}.
                    </td>
                  </tr>
                ) : (
                  monthlyEntries.map((item, idx) => (
                    <tr key={item.id} className="align-top">
                      <td className="border border-slate-800 px-2 py-2 text-center font-mono tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-800 px-2 py-2 whitespace-nowrap">
                        {formatTanggalSingkat(item.tanggal)}
                      </td>
                      <td className="border border-slate-800 px-2.5 py-2 whitespace-pre-wrap leading-relaxed">
                        {item.uraian}
                      </td>
                      <td className="border border-slate-800 px-2.5 py-2 whitespace-pre-wrap leading-relaxed">
                        {item.output?.trim() || '-'}
                      </td>
                      <td className="border border-slate-800 px-2 py-2 text-center font-mono tabular-nums">
                        {item.volume}
                      </td>
                      <td className="border border-slate-800 px-2 py-2">{item.satuan}</td>
                      <td className="border border-slate-800 px-2 py-2 whitespace-pre-wrap leading-relaxed">
                        {item.keterangan?.trim() || '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Blok Tanda Tangan Sejajar Horizontal dengan Jarak Standar yang Rapi */}
          <div className="print-signatures mt-9 grid grid-cols-2 gap-x-8 text-[13px] leading-snug">
            {/* Baris 1: Header Jabatan / Tanggal Penandatanganan */}
            <div className="pl-2 text-left">
              <p className="text-slate-900">Mengetahui,</p>
              <p className="text-slate-900">{leftSignerTitle}</p>
            </div>
            <div className="pl-6 text-left">
              <p className="text-slate-900">
                {profile.kota?.trim() || 'Ende'}, {signatureDateText}
              </p>
              <p className="text-slate-900">Yang Melaporkan,</p>
            </div>

            {/* Baris 2: Ruang Tanda Tangan Standar Sejajar */}
            <div className="h-16" aria-hidden="true" />
            <div className="h-16" aria-hidden="true" />

            {/* Baris 3: Nama & NIP Penandatangan */}
            <div className="pl-2 text-left">
              <p className="font-bold underline underline-offset-4 text-slate-950">
                {profile.atasanNama || '........................................'}
              </p>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-800">
                NIP. {profile.atasanNip || '................................'}
              </p>
            </div>
            <div className="pl-6 text-left">
              <p className="font-bold underline underline-offset-4 text-slate-950">
                {profile.nama || '........................................'}
              </p>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-800">
                NIP. {profile.nip || '................................'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
