import React, { useEffect, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  FileSpreadsheet,
  FolderSearch,
  LogOut,
  PlusCircle,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { EmployeeProfile, SheetsConfig } from '../types/lckh';
import { PANGKAT_GOL_OPTIONS, formatMonthlyTabName } from '../utils/formatters';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';
import { DriveSpreadsheetFile } from '../services/googleSheets';

interface ProfileSettingsViewProps {
  profile: EmployeeProfile;
  onUpdateProfile: (next: EmployeeProfile) => void;
  sheetsConfig: SheetsConfig;
  onUpdateSheetsConfig: (next: SheetsConfig) => void;
  selectedMonthKey: string;
  googleUser: User | null;
  hasToken: boolean;
  isOnline: boolean;
  isLoggingIn: boolean;
  isSyncingSheets: boolean;
  isFlushingQueue: boolean;
  pendingQueueCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  driveFiles: DriveSpreadsheetFile[];
  isSearchingDrive: boolean;
  onConnectByName: (name: string) => void;
  onListDriveFiles: () => void;
  onSelectDriveFile: (file: DriveSpreadsheetFile) => void;
  onRequestCreateSpreadsheet: (name: string) => void;
  onRequestSyncMonth: () => void;
  onRequestLoadMonth: () => void;
  onManualSyncQueue: () => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  profile,
  onUpdateProfile,
  sheetsConfig,
  onUpdateSheetsConfig,
  selectedMonthKey,
  googleUser,
  hasToken,
  isOnline,
  isLoggingIn,
  isSyncingSheets,
  isFlushingQueue,
  pendingQueueCount,
  onSignIn,
  onSignOut,
  driveFiles,
  isSearchingDrive,
  onConnectByName,
  onListDriveFiles,
  onSelectDriveFile,
  onRequestCreateSpreadsheet,
  onRequestSyncMonth,
  onRequestLoadMonth,
  onManualSyncQueue,
}) => {
  const [showCustomPangkat, setShowCustomPangkat] = useState(
    Boolean(profile.pangkatGol && !PANGKAT_GOL_OPTIONS.includes(profile.pangkatGol))
  );

  useEffect(() => {
    if (profile.pangkatGol && !PANGKAT_GOL_OPTIONS.includes(profile.pangkatGol)) {
      setShowCustomPangkat(true);
    }
  }, [profile.pangkatGol]);

  const handleField = (field: keyof EmployeeProfile, value: string) => {
    onUpdateProfile({
      ...profile,
      [field]: value,
    });
  };

  const activeTabPreview = formatMonthlyTabName(selectedMonthKey);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Identitas Pegawai & Pejabat Penilai */}
      <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <UserCheck className="h-5 w-5 text-[#0F2942]" />
            <h2 className="text-base font-bold text-slate-900">Identitas Pegawai & Pejabat Penilai</h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D7A5F]">
            <Check className="h-3.5 w-3.5" />
            Tersimpan otomatis di perangkat
          </span>
        </div>

        <div className="mt-5 space-y-6">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Data Pegawai (Yang Melaporkan)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-nama">
                  Nama Lengkap & Gelar
                </label>
                <input
                  id="prof-nama"
                  type="text"
                  value={profile.nama}
                  onChange={(e) => handleField('nama', e.target.value)}
                  placeholder="Contoh: Budi Santoso, S.Kom."
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-nip">
                  NIP
                </label>
                <input
                  id="prof-nip"
                  type="text"
                  inputMode="numeric"
                  value={profile.nip}
                  onChange={(e) => handleField('nip', e.target.value)}
                  placeholder="19900101 202012 1 001"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-pangkat">
                    Pangkat / Gol. Ruang
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCustomPangkat((prev) => !prev)}
                    className="text-[11px] font-semibold text-[#0D7A5F] hover:underline"
                  >
                    {showCustomPangkat ? 'Pilih Daftar' : 'Ketik Manual'}
                  </button>
                </div>
                {showCustomPangkat ? (
                  <input
                    id="prof-pangkat"
                    type="text"
                    value={profile.pangkatGol}
                    onChange={(e) => handleField('pangkatGol', e.target.value)}
                    placeholder="Contoh: Penata Muda / III.a"
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                  />
                ) : (
                  <select
                    id="prof-pangkat"
                    value={PANGKAT_GOL_OPTIONS.includes(profile.pangkatGol) ? profile.pangkatGol : ''}
                    onChange={(e) => handleField('pangkatGol', e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F2942] focus:outline-none"
                  >
                    <option value="">-- Pilih Pangkat / Gol. Ruang --</option>
                    {PANGKAT_GOL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-jabatan">
                  Jabatan
                </label>
                <input
                  id="prof-jabatan"
                  type="text"
                  value={profile.jabatan}
                  onChange={(e) => handleField('jabatan', e.target.value)}
                  placeholder="Contoh: Pranata Komputer Ahli Pertama"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-unit">
                  Unit Kerja / Instansi
                </label>
                <input
                  id="prof-unit"
                  type="text"
                  value={profile.unitKerja}
                  onChange={(e) => handleField('unitKerja', e.target.value)}
                  placeholder="Contoh: Dinas Komunikasi dan Informatika"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="prof-kota">
                  Kota Penandatanganan
                </label>
                <input
                  id="prof-kota"
                  type="text"
                  value={profile.kota}
                  onChange={(e) => handleField('kota', e.target.value)}
                  placeholder="Contoh: Jakarta"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Pejabat Penilai (Atasan Langsung)
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700" htmlFor="atasan-nama">
                  Nama Pejabat Penilai
                </label>
                <input
                  id="atasan-nama"
                  type="text"
                  value={profile.atasanNama}
                  onChange={(e) => handleField('atasanNama', e.target.value)}
                  placeholder="Contoh: Drs. Ahmad Wijaya, M.Si."
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="atasan-nip">
                  NIP Pejabat Penilai
                </label>
                <input
                  id="atasan-nip"
                  type="text"
                  inputMode="numeric"
                  value={profile.atasanNip}
                  onChange={(e) => handleField('atasanNip', e.target.value)}
                  placeholder="19750510 200003 1 002"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="atasan-jabatan">
                  Jabatan Pejabat Penilai
                </label>
                <input
                  id="atasan-jabatan"
                  type="text"
                  value={profile.atasanJabatan}
                  onChange={(e) => handleField('atasanJabatan', e.target.value)}
                  placeholder="Kepala Kantor Kementerian Agama Kabupaten Ende"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Right Column: Google Sheets Integration + Android PWA Install */}
      <div className="lg:col-span-5 space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <FileSpreadsheet className="h-5 w-5 text-[#0D7A5F]" />
            <h2 className="text-base font-bold text-slate-900">Integrasi Google Sheets</h2>
          </div>

          <div className="mt-4 space-y-4">
            {pendingQueueCount > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <p className="font-semibold">
                  {pendingQueueCount} perubahan menunggu sinkronisasi offline
                </p>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  {!isOnline
                    ? 'Perangkat sedang offline. Antrean tetap tersimpan aman dan akan disinkronkan otomatis saat online.'
                    : !hasToken
                      ? 'Masuk kembali ke akun Google agar antrean dapat disinkronkan otomatis.'
                      : 'Tekan Sinkronkan Ulang Antrean untuk langsung mengirim antrean tertunda ke Google Sheets.'}
                </p>
                {hasToken && (
                  <button
                    type="button"
                    onClick={onManualSyncQueue}
                    disabled={isFlushingQueue || isSyncingSheets || !isOnline}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 self-start rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isFlushingQueue ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isFlushingQueue
                        ? 'Menyinkronkan Antrean...'
                        : `Sinkronkan Ulang Antrean (${pendingQueueCount})`}
                    </span>
                  </button>
                )}
              </div>
            )}

            {!hasToken ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900">
                  {googleUser
                    ? `Sesi akses untuk ${googleUser.email} perlu diperbarui.`
                    : 'Hubungkan akun Google Anda'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Masuk dengan Google agar E-LCKH dapat menemukan file Google Spreadsheet Anda dan membuat tab bulanan otomatis ({activeTabPreview}).
                </p>
                <div className="mt-3">
                  <GoogleSignInButton
                    onClick={onSignIn}
                    loading={isLoggingIn}
                    label={googleUser ? 'Perbarui Akses Google' : 'Sign in with Google'}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-emerald-800">Akun Google Terhubung</p>
                  <p className="truncate text-sm font-bold text-emerald-950">
                    {googleUser?.email || googleUser?.displayName || 'Terautentikasi'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Keluar</span>
                </button>
              </div>
            )}

            <div>
              <label
                className="block text-xs font-semibold text-slate-700"
                htmlFor="sheets-filename"
              >
                Nama File Google Spreadsheet
              </label>
              <input
                id="sheets-filename"
                type="text"
                value={sheetsConfig.spreadsheetName}
                onChange={(e) =>
                  onUpdateSheetsConfig({
                    ...sheetsConfig,
                    spreadsheetName: e.target.value,
                  })
                }
                placeholder="Contoh: LCKH_Pegawai_2026"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Tab bulanan dibuat otomatis sesuai bulan laporan, misalnya:{' '}
                <strong className="font-semibold text-slate-800">{activeTabPreview}</strong>.
              </p>
            </div>

            {hasToken && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onConnectByName(sheetsConfig.spreadsheetName)}
                  disabled={isSearchingDrive || !sheetsConfig.spreadsheetName.trim()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A5F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0A624C] transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <FolderSearch className="h-4 w-4 shrink-0" />
                  <span>Cari & Hubungkan</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRequestCreateSpreadsheet(sheetsConfig.spreadsheetName)}
                  disabled={isSearchingDrive || !sheetsConfig.spreadsheetName.trim()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <PlusCircle className="h-4 w-4 shrink-0" />
                  <span>Buat File Baru</span>
                </button>
                <button
                  type="button"
                  onClick={onListDriveFiles}
                  disabled={isSearchingDrive}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isSearchingDrive ? 'animate-spin' : ''}`} />
                  <span>Daftar Drive</span>
                </button>
              </div>
            )}

            {sheetsConfig.spreadsheetId && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">Spreadsheet Terpilih</span>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${sheetsConfig.spreadsheetId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[#0D7A5F] hover:underline"
                  >
                    Buka di Google Sheets
                  </a>
                </div>
                <p className="mt-1 font-medium text-slate-900">{sheetsConfig.spreadsheetName}</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  ID: {sheetsConfig.spreadsheetId}
                </p>

                {hasToken && (
                  <div className="mt-3 border-t border-slate-200/80 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={onRequestLoadMonth}
                        disabled={isSyncingSheets}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <CloudDownload className="h-3.5 w-3.5 shrink-0" />
                        <span>Muat Tab ({activeTabPreview})</span>
                      </button>
                      <button
                        type="button"
                        onClick={onRequestSyncMonth}
                        disabled={isSyncingSheets}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0F2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#163A5F] transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <CloudUpload className="h-3.5 w-3.5 shrink-0" />
                        <span>{isSyncingSheets ? 'Menyinkronkan...' : `Sinkronkan (${activeTabPreview})`}</span>
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                      Sinkronisasi memperbarui blok identitas di tab bulanan. Saat menekan{' '}
                      <strong className="font-semibold text-slate-700">Muat Tab</strong>, data
                      identitas dari sheet otomatis mengisi kolom profil yang masih kosong tanpa
                      menimpa data yang sudah Anda isi.
                    </p>
                  </div>
                )}
              </div>
            )}

            {driveFiles.length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold text-slate-700">
                  Pilih dari Spreadsheet di Google Drive:
                </p>
                <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {driveFiles.map((file) => {
                    const isSelected = file.id === sheetsConfig.spreadsheetId;
                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => onSelectDriveFile(file)}
                        className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          isSelected
                            ? 'border-[#0D7A5F] bg-emerald-50/70 text-emerald-950 font-semibold'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{file.name}</span>
                        {isSelected && <Check className="h-4 w-4 shrink-0 text-[#0D7A5F]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* PWA Android / Desktop Install Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">Install E-LCKH di Layar Utama</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Pasang aplikasi E-LCKH ke layar utama HP Android atau desktop agar bisa dibuka instan seperti aplikasi native dan tetap mencatat kegiatan saat offline.
          </p>
          <div className="mt-4">
            <PWAInstallButton variant="panel" />
          </div>
        </section>
      </div>
    </div>
  );
};
