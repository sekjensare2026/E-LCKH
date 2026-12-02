import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  ClipboardEdit,
  FileSpreadsheet,
  Printer,
  Settings,
  X,
} from 'lucide-react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DailyInputView } from './components/DailyInputView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RekapPrintView } from './components/RekapPrintView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  DriveSpreadsheetFile,
  createSpreadsheet,
  findSpreadsheetByName,
  loadMonthlyEntriesFromSheet,
  searchSpreadsheets,
  syncMonthlyEntriesToSheet,
  syncQueuedMonthChangesToSheet,
} from './services/googleSheets';
import {
  AppTab,
  EmployeeProfile,
  LckhEntry,
  OfflineSyncQueueItem,
  SheetsConfig,
} from './types/lckh';
import { formatMonthlyTabName, getMonthKeyFromDate, getTodayISO } from './utils/formatters';

const STORAGE_PROFILE_KEY = 'elckh_profile_v1';
const STORAGE_ENTRIES_KEY = 'elckh_entries_v1';
const STORAGE_SHEETS_KEY = 'elckh_sheets_v1';
const STORAGE_SYNC_QUEUE_KEY = 'elckh_sync_queue_v1';

const DEFAULT_PROFILE: EmployeeProfile = {
  nama: '',
  nip: '',
  jabatan: '',
  pangkatGol: '',
  unitKerja: '',
  kota: 'Jakarta',
  atasanNama: '',
  atasanNip: '',
  atasanJabatan: '',
};

const DEFAULT_SHEETS_CONFIG: SheetsConfig = {
  spreadsheetName: 'LCKH_Pegawai_2026',
  spreadsheetId: '',
  lastSyncedAt: null,
  lastSyncedTab: null,
};

function loadJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function loadEntriesStorage(): LckhEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_ENTRIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSyncQueueStorage(): OfflineSyncQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function queueItemKey(item: Pick<OfflineSyncQueueItem, 'monthKey' | 'entryId'>): string {
  return `${item.monthKey}::${item.entryId}`;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  action: () => Promise<void> | void;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<AppTab>('input');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(() =>
    getTodayISO().slice(0, 7)
  );

  const [profile, setProfile] = useState<EmployeeProfile>(() =>
    loadJsonStorage(STORAGE_PROFILE_KEY, DEFAULT_PROFILE)
  );
  const [entries, setEntries] = useState<LckhEntry[]>(() => loadEntriesStorage());
  const [sheetsConfig, setSheetsConfig] = useState<SheetsConfig>(() =>
    loadJsonStorage(STORAGE_SHEETS_KEY, DEFAULT_SHEETS_CONFIG)
  );
  const [syncQueue, setSyncQueue] = useState<OfflineSyncQueueItem[]>(() =>
    loadSyncQueueStorage()
  );

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [hasToken, setHasToken] = useState<boolean>(false);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [isSearchingDrive, setIsSearchingDrive] = useState<boolean>(false);
  const [isSyncingSheets, setIsSyncingSheets] = useState<boolean>(false);
  const [isFlushingQueue, setIsFlushingQueue] = useState<boolean>(false);
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [confirmLoading, setConfirmLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const syncQueueRef = useRef<OfflineSyncQueueItem[]>(syncQueue);
  const entriesRef = useRef<LckhEntry[]>(entries);
  const profileRef = useRef<EmployeeProfile>(profile);
  const sheetsConfigRef = useRef<SheetsConfig>(sheetsConfig);
  const isFlushingRef = useRef<boolean>(false);

  syncQueueRef.current = syncQueue;
  entriesRef.current = entries;
  profileRef.current = profile;
  sheetsConfigRef.current = sheetsConfig;

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Auto-save profile, entries, and sheets config to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage quota errors
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ENTRIES_KEY, JSON.stringify(entries));
    } catch {
      // ignore storage quota errors
    }
  }, [entries]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SHEETS_KEY, JSON.stringify(sheetsConfig));
    } catch {
      // ignore storage quota errors
    }
  }, [sheetsConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SYNC_QUEUE_KEY, JSON.stringify(syncQueue));
    } catch {
      // ignore storage quota errors
    }
  }, [syncQueue]);

  // Initialize Firebase Google Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (user) => {
        setGoogleUser(user);
        setHasToken(Boolean(getAccessToken()));
      },
      (user) => {
        setGoogleUser(user);
        setHasToken(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        clearAccessToken();
        setHasToken(false);
        showNotice(
          'error',
          'Sesi Google kedaluwarsa. Antrean lokal tetap aman — silakan masuk kembali lalu klik Sinkronkan Ulang.'
        );
        return true;
      }
      return false;
    },
    [showNotice]
  );

  const enqueueSyncChanges = useCallback((incoming: OfflineSyncQueueItem[]) => {
    const map = new Map<string, OfflineSyncQueueItem>();
    for (const existing of syncQueueRef.current) {
      map.set(queueItemKey(existing), existing);
    }
    for (const item of incoming) {
      map.set(queueItemKey(item), item);
    }
    const nextQueue = Array.from(map.values()).sort((a, b) =>
      a.queuedAt.localeCompare(b.queuedAt)
    );
    syncQueueRef.current = nextQueue;
    setSyncQueue(nextQueue);
  }, []);

  const flushSyncQueue = useCallback(
    async (options?: { manual?: boolean; silentIfNothing?: boolean }) => {
      const manual = Boolean(options?.manual);
      if (isFlushingRef.current) return;

      const snapshot = syncQueueRef.current;
      if (snapshot.length === 0) {
        if (manual && !options?.silentIfNothing) {
          showNotice('success', 'Semua catatan kegiatan sudah tersinkron dengan Google Sheets.');
        }
        return;
      }

      if (!navigator.onLine) {
        if (manual) {
          showNotice(
            'error',
            `Perangkat masih offline. ${snapshot.length} perubahan tetap aman di perangkat dan akan disinkronkan otomatis saat online.`
          );
        }
        return;
      }

      const token = getAccessToken();
      if (!token) {
        if (manual) {
          showNotice(
            'error',
            'Sesi Google belum aktif. Hubungkan akun Google Anda untuk menyinkronkan antrean tertunda.'
          );
        }
        return;
      }

      isFlushingRef.current = true;
      setIsFlushingQueue(true);

      try {
        let targetSpreadsheetId = sheetsConfigRef.current.spreadsheetId;
        const targetSpreadsheetName =
          sheetsConfigRef.current.spreadsheetName.trim() || 'LCKH_Pegawai_2026';

        if (!targetSpreadsheetId) {
          const found = await findSpreadsheetByName(token, targetSpreadsheetName);
          if (!found) {
            const missingMsg = `File "${targetSpreadsheetName}" belum ditemukan di Google Drive.`;
            const withErr = syncQueueRef.current.map((item) => ({
              ...item,
              lastError: missingMsg,
            }));
            syncQueueRef.current = withErr;
            setSyncQueue(withErr);
            if (manual) {
              setActiveTab('profil');
              showNotice(
                'error',
                `${missingMsg} Pilih atau buat file Spreadsheet di menu Profil & Sheets, lalu tekan Sinkronkan Ulang.`
              );
            }
            return;
          }
          targetSpreadsheetId = found.id;
          const nextConfig: SheetsConfig = {
            ...sheetsConfigRef.current,
            spreadsheetName: found.name,
            spreadsheetId: found.id,
          };
          sheetsConfigRef.current = nextConfig;
          setSheetsConfig(nextConfig);
        }

        const byMonth = new Map<string, OfflineSyncQueueItem[]>();
        for (const item of snapshot) {
          const group = byMonth.get(item.monthKey) ?? [];
          group.push(item);
          byMonth.set(item.monthKey, group);
        }

        let syncedItemCount = 0;
        let lastSyncedTabTitle = '';
        let hadRecoverableError = false;
        let lastErrorMessage = '';

        for (const [monthKey, monthItems] of byMonth.entries()) {
          const tabName = formatMonthlyTabName(monthKey);
          try {
            const res = await syncQueuedMonthChangesToSheet(
              token,
              targetSpreadsheetId,
              tabName,
              monthKey,
              profileRef.current,
              monthItems
            );

            syncedItemCount += monthItems.length;
            lastSyncedTabTitle = res.tabTitle;

            // Remove ONLY queue items whose queuedAt matches what we just flushed
            const processedTimestampByKey = new Map<string, string>();
            for (const item of monthItems) {
              processedTimestampByKey.set(queueItemKey(item), item.queuedAt);
            }

            const remainingQueue = syncQueueRef.current.filter((item) => {
              const flushedAt = processedTimestampByKey.get(queueItemKey(item));
              return !flushedAt || item.queuedAt !== flushedAt;
            });
            syncQueueRef.current = remainingQueue;
            setSyncQueue(remainingQueue);

            // Mark synced entries as 'synced' if they weren't edited again while sync was in-flight
            const syncedIdsReady = new Set(
              monthItems
                .filter((q) => {
                  if (q.action !== 'upsert') return false;
                  const stillPending = remainingQueue.some(
                    (rem) => rem.entryId === q.entryId && rem.monthKey === q.monthKey
                  );
                  return !stillPending;
                })
                .map((q) => q.entryId)
            );

            if (syncedIdsReady.size > 0) {
              setEntries((prev) =>
                prev.map((entry) =>
                  syncedIdsReady.has(entry.id)
                    ? { ...entry, syncStatus: 'synced', syncError: undefined }
                    : entry
                )
              );
            }

            const nowIso = new Date().toISOString();
            setSheetsConfig((prev) => ({
              ...prev,
              lastSyncedAt: nowIso,
              lastSyncedTab: res.tabTitle,
            }));
          } catch (err) {
            if (handleAuthError(err)) {
              const authErrQueue = syncQueueRef.current.map((item) => ({
                ...item,
                lastError: 'Sesi Google kedaluwarsa',
              }));
              syncQueueRef.current = authErrQueue;
              setSyncQueue(authErrQueue);
              return;
            }
            hadRecoverableError = true;
            lastErrorMessage =
              err instanceof Error ? err.message : 'Gangguan koneksi ke Google Sheets';

            const failedKeys = new Set(monthItems.map((m) => queueItemKey(m)));
            const updatedQueue = syncQueueRef.current.map((item) =>
              failedKeys.has(queueItemKey(item))
                ? { ...item, lastError: lastErrorMessage }
                : item
            );
            syncQueueRef.current = updatedQueue;
            setSyncQueue(updatedQueue);

            const failedEntryIds = new Set(
              monthItems.filter((m) => m.action === 'upsert').map((m) => m.entryId)
            );
            setEntries((prev) =>
              prev.map((entry) =>
                failedEntryIds.has(entry.id)
                  ? { ...entry, syncStatus: 'error', syncError: lastErrorMessage }
                  : entry
              )
            );
          }
        }

        if (syncedItemCount > 0 && !hadRecoverableError) {
          showNotice(
            'success',
            `${syncedItemCount} perubahan berhasil disinkronkan ke Google Sheets (${lastSyncedTabTitle}).`
          );
        } else if (syncedItemCount > 0 && hadRecoverableError) {
          showNotice(
            'error',
            `${syncedItemCount} perubahan tersinkron, namun sebagian antrean gagal (${lastErrorMessage}). Antrean tetap tersimpan untuk dicoba ulang.`
          );
        } else if (hadRecoverableError) {
          showNotice(
            'error',
            `Sinkronisasi antrean tertunda (${lastErrorMessage}). Data tetap aman di perangkat — gunakan Sinkronkan Ulang saat siap.`
          );
        }
      } catch (err) {
        if (!handleAuthError(err)) {
          const msg =
            err instanceof Error ? err.message : 'Gagal memproses antrean sinkronisasi.';
          showNotice(
            'error',
            `${msg} Antrean lokal tetap aman dan tidak terhapus.`
          );
        }
      } finally {
        isFlushingRef.current = false;
        setIsFlushingQueue(false);
      }
    },
    [handleAuthError, showNotice]
  );

  // Automatic flush when connection returns, tab regains focus, or Google token becomes active
  useEffect(() => {
    if (!isOnline || !hasToken || syncQueue.length === 0) return;
    const timer = window.setTimeout(() => {
      void flushSyncQueue({ silentIfNothing: true });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isOnline, hasToken, sheetsConfig.spreadsheetId, syncQueue.length, flushSyncQueue]);

  useEffect(() => {
    const handleWakeSync = () => {
      if (
        navigator.onLine &&
        getAccessToken() &&
        syncQueueRef.current.length > 0 &&
        document.visibilityState !== 'hidden'
      ) {
        void flushSyncQueue({ silentIfNothing: true });
      }
    };

    window.addEventListener('online', handleWakeSync);
    window.addEventListener('focus', handleWakeSync);
    document.addEventListener('visibilitychange', handleWakeSync);
    return () => {
      window.removeEventListener('online', handleWakeSync);
      window.removeEventListener('focus', handleWakeSync);
      document.removeEventListener('visibilitychange', handleWakeSync);
    };
  }, [flushSyncQueue]);

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setHasToken(true);
        showNotice('success', `Terhubung ke akun Google (${result.user.email ?? 'Berhasil'}).`);

        // Automatically look up configured spreadsheet name if not bound to an ID yet
        if (sheetsConfig.spreadsheetName.trim() && !sheetsConfig.spreadsheetId) {
          try {
            const found = await findSpreadsheetByName(
              result.accessToken,
              sheetsConfig.spreadsheetName
            );
            if (found) {
              const nextConfig: SheetsConfig = {
                ...sheetsConfigRef.current,
                spreadsheetName: found.name,
                spreadsheetId: found.id,
              };
              sheetsConfigRef.current = nextConfig;
              setSheetsConfig(nextConfig);
              showNotice('success', `Spreadsheet "${found.name}" ditemukan & terhubung.`);
            }
          } catch {
            // Silently ignore auto-lookup error
          }
        }

        if (syncQueueRef.current.length > 0 && navigator.onLine) {
          window.setTimeout(() => {
            void flushSyncQueue({ silentIfNothing: true });
          }, 250);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal login Google.';
      showNotice('error', msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setGoogleUser(null);
    setHasToken(false);
    setDriveFiles([]);
    showNotice('success', 'Sesi Google telah diputuskan.');
  };

  const handleConnectByName = async (name: string) => {
    const token = getAccessToken();
    if (!token) {
      showNotice('error', 'Silakan masuk dengan Google terlebih dahulu.');
      return;
    }
    setIsSearchingDrive(true);
    try {
      const found = await findSpreadsheetByName(token, name);
      if (!found) {
        showNotice(
          'error',
          `File "${name}" tidak ditemukan di Google Drive. Anda dapat menekan "Buat File Baru".`
        );
        return;
      }
      setSheetsConfig((prev) => ({
        ...prev,
        spreadsheetName: found.name,
        spreadsheetId: found.id,
      }));
      showNotice('success', `Berhasil terhubung ke "${found.name}".`);
    } catch (err) {
      if (!handleAuthError(err)) {
        showNotice('error', err instanceof Error ? err.message : 'Gagal mencari file Spreadsheet.');
      }
    } finally {
      setIsSearchingDrive(false);
    }
  };

  const handleListDriveFiles = async () => {
    const token = getAccessToken();
    if (!token) {
      showNotice('error', 'Silakan masuk dengan Google terlebih dahulu.');
      return;
    }
    setIsSearchingDrive(true);
    try {
      const files = await searchSpreadsheets(token);
      setDriveFiles(files);
      if (files.length === 0) {
        showNotice('error', 'Belum ada file Google Spreadsheet di Google Drive Anda.');
      }
    } catch (err) {
      if (!handleAuthError(err)) {
        showNotice('error', err instanceof Error ? err.message : 'Gagal memuat daftar Google Drive.');
      }
    } finally {
      setIsSearchingDrive(false);
    }
  };

  const handleSelectDriveFile = (file: DriveSpreadsheetFile) => {
    setSheetsConfig((prev) => ({
      ...prev,
      spreadsheetName: file.name,
      spreadsheetId: file.id,
    }));
    showNotice('success', `Spreadsheet "${file.name}" dipilih.`);
  };

  const handleRequestCreateSpreadsheet = (name: string) => {
    const cleanName = name.trim() || 'LCKH_Pegawai_2026';
    const tabName = formatMonthlyTabName(selectedMonthKey);
    setPendingConfirm({
      title: 'Buat Google Spreadsheet Baru?',
      description: `Aplikasi akan membuat file Google Spreadsheet baru bernama "${cleanName}" di Google Drive Anda dengan tab awal "${tabName}".`,
      confirmLabel: 'Buat File Spreadsheet',
      tone: 'primary',
      action: async () => {
        const token = getAccessToken();
        if (!token) {
          showNotice('error', 'Silakan masuk dengan Google terlebih dahulu.');
          return;
        }
        const created = await createSpreadsheet(token, cleanName, tabName);
        setSheetsConfig((prev) => ({
          ...prev,
          spreadsheetName: created.title,
          spreadsheetId: created.spreadsheetId,
        }));
        showNotice('success', `File "${created.title}" berhasil dibuat dan terhubung.`);
      },
    });
  };

  const handleSaveEntry = (
    data: Omit<LckhEntry, 'id' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => {
    const nowIso = new Date().toISOString();
    const newMonthKey = getMonthKeyFromDate(data.tanggal);
    const canAutoSyncNow =
      navigator.onLine &&
      Boolean(getAccessToken()) &&
      Boolean(
        sheetsConfigRef.current.spreadsheetId ||
          sheetsConfigRef.current.spreadsheetName.trim()
      );

    if (editingId) {
      const previous = entriesRef.current.find((item) => item.id === editingId);
      const updatedEntry: LckhEntry = {
        ...(previous ?? {
          id: editingId,
          createdAt: nowIso,
        }),
        ...data,
        id: editingId,
        updatedAt: nowIso,
        syncStatus: 'pending',
        syncError: undefined,
      };

      setEntries((prev) =>
        prev.map((item) => (item.id === editingId ? updatedEntry : item))
      );

      const queueBatch: OfflineSyncQueueItem[] = [];
      if (previous) {
        const oldMonthKey = getMonthKeyFromDate(previous.tanggal);
        if (oldMonthKey && oldMonthKey !== newMonthKey) {
          queueBatch.push({
            entryId: editingId,
            monthKey: oldMonthKey,
            action: 'delete',
            queuedAt: nowIso,
          });
        }
      }
      queueBatch.push({
        entryId: editingId,
        monthKey: newMonthKey,
        action: 'upsert',
        entry: updatedEntry,
        queuedAt: nowIso,
      });
      enqueueSyncChanges(queueBatch);

      if (canAutoSyncNow) {
        showNotice('success', 'Perubahan tersimpan. Menyinkronkan ke Google Sheets...');
        window.setTimeout(() => {
          void flushSyncQueue({ silentIfNothing: true });
        }, 50);
      } else {
        showNotice(
          'success',
          'Perubahan kegiatan tersimpan lokal (Menunggu Sinkronisasi Offline).'
        );
      }
    } else {
      const newEntry: LckhEntry = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `lckh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...data,
        createdAt: nowIso,
        updatedAt: nowIso,
        syncStatus: 'pending',
      };
      setEntries((prev) => [...prev, newEntry]);
      enqueueSyncChanges([
        {
          entryId: newEntry.id,
          monthKey: newMonthKey,
          action: 'upsert',
          entry: newEntry,
          queuedAt: nowIso,
        },
      ]);

      if (canAutoSyncNow) {
        showNotice('success', 'Kegiatan tersimpan. Menyinkronkan ke Google Sheets...');
        window.setTimeout(() => {
          void flushSyncQueue({ silentIfNothing: true });
        }, 50);
      } else {
        showNotice(
          'success',
          'Kegiatan harian tersimpan di perangkat (Menunggu Sinkronisasi Offline).'
        );
      }
    }
  };

  const handleRequestDeleteEntry = (entry: LckhEntry) => {
    setPendingConfirm({
      title: 'Hapus Catatan Kegiatan?',
      description: `Kegiatan "${entry.uraian.slice(0, 80)}${
        entry.uraian.length > 80 ? '...' : ''
      }" akan dihapus dari daftar perangkat dan dijadwalkan untuk dihapus dari Google Sheets.`,
      confirmLabel: 'Hapus Catatan',
      tone: 'danger',
      action: () => {
        const nowIso = new Date().toISOString();
        const monthKey = getMonthKeyFromDate(entry.tanggal);
        setEntries((prev) => prev.filter((item) => item.id !== entry.id));
        enqueueSyncChanges([
          {
            entryId: entry.id,
            monthKey,
            action: 'delete',
            queuedAt: nowIso,
          },
        ]);

        const canAutoSyncNow =
          navigator.onLine &&
          Boolean(getAccessToken()) &&
          Boolean(
            sheetsConfigRef.current.spreadsheetId ||
              sheetsConfigRef.current.spreadsheetName.trim()
          );

        if (canAutoSyncNow) {
          showNotice('success', 'Catatan dihapus. Menyinkronkan perubahan ke Google Sheets...');
          window.setTimeout(() => {
            void flushSyncQueue({ silentIfNothing: true });
          }, 50);
        } else {
          showNotice(
            'success',
            'Catatan kegiatan dihapus lokal (Menunggu Sinkronisasi Offline).'
          );
        }
      },
    });
  };

  const monthlyEntriesForSelectedMonth = useMemo(() => {
    return entries.filter((e) => e.tanggal.startsWith(selectedMonthKey));
  }, [entries, selectedMonthKey]);

  const clearQueueAndMarkMonthSynced = useCallback(
    (monthKey: string, syncStartedAtIso: string) => {
      const remainingQueue = syncQueueRef.current.filter(
        (item) => item.monthKey !== monthKey || item.queuedAt > syncStartedAtIso
      );
      syncQueueRef.current = remainingQueue;
      setSyncQueue(remainingQueue);

      setEntries((prev) =>
        prev.map((entry) => {
          if (!entry.tanggal.startsWith(monthKey)) return entry;
          const stillQueued = remainingQueue.some(
            (q) => q.entryId === entry.id && q.monthKey === monthKey
          );
          if (stillQueued || entry.updatedAt > syncStartedAtIso) return entry;
          return { ...entry, syncStatus: 'synced', syncError: undefined };
        })
      );
    },
    []
  );

  const handleRequestSyncMonth = () => {
    if (!navigator.onLine) {
      showNotice(
        'error',
        'Perangkat sedang offline. Catatan dan antrean lokal tetap aman dan akan disinkronkan saat online.'
      );
      return;
    }

    const token = getAccessToken();
    if (!token) {
      showNotice('error', 'Silakan hubungkan akun Google Anda terlebih dahulu.');
      return;
    }

    const tabName = formatMonthlyTabName(selectedMonthKey);
    const targetName = sheetsConfig.spreadsheetName.trim() || 'LCKH_Pegawai_2026';

    if (!sheetsConfig.spreadsheetId) {
      setPendingConfirm({
        title: `Hubungkan & Sinkronkan ke "${targetName}"?`,
        description: `Aplikasi akan mencari file "${targetName}" di Google Drive (atau membukanya di tab Pengaturan jika belum dibuat), lalu menulis ${monthlyEntriesForSelectedMonth.length} kegiatan ke tab bulanan "${tabName}".`,
        confirmLabel: 'Cari & Sinkronkan',
        tone: 'primary',
        action: async () => {
          const syncStartedAt = new Date().toISOString();
          setIsSyncingSheets(true);
          try {
            const found = await findSpreadsheetByName(token, targetName);
            if (!found) {
              setActiveTab('profil');
              showNotice(
                'error',
                `File "${targetName}" belum ditemukan. Silakan buat baru atau pilih file di menu Profil & Sheets.`
              );
              return;
            }
            const res = await syncMonthlyEntriesToSheet(
              token,
              found.id,
              tabName,
              profile,
              monthlyEntriesForSelectedMonth
            );
            clearQueueAndMarkMonthSynced(selectedMonthKey, syncStartedAt);
            setSheetsConfig({
              spreadsheetName: found.name,
              spreadsheetId: found.id,
              lastSyncedAt: new Date().toISOString(),
              lastSyncedTab: res.tabTitle,
            });
            showNotice(
              'success',
              `Berhasil menyinkronkan ${res.rowCount} baris ke tab "${res.tabTitle}" pada "${found.name}".`
            );
          } catch (err) {
            if (!handleAuthError(err)) {
              showNotice(
                'error',
                err instanceof Error ? err.message : 'Gagal menyinkronkan ke Google Sheets.'
              );
            }
          } finally {
            setIsSyncingSheets(false);
          }
        },
      });
      return;
    }

    setPendingConfirm({
      title: `Sinkronkan ke Tab "${tabName}"?`,
      description: `Data pada tab "${tabName}" di file Google Spreadsheet "${sheetsConfig.spreadsheetName}" akan diperbarui dengan ${monthlyEntriesForSelectedMonth.length} catatan kegiatan (nomor urut otomatis). Jika tab "${tabName}" belum ada, tab akan dibuat otomatis.`,
      confirmLabel: 'Ya, Sinkronkan Sekarang',
      tone: 'primary',
      action: async () => {
        const syncStartedAt = new Date().toISOString();
        setIsSyncingSheets(true);
        try {
          const res = await syncMonthlyEntriesToSheet(
            token,
            sheetsConfig.spreadsheetId,
            tabName,
            profile,
            monthlyEntriesForSelectedMonth
          );
          clearQueueAndMarkMonthSynced(selectedMonthKey, syncStartedAt);
          setSheetsConfig((prev) => ({
            ...prev,
            lastSyncedAt: new Date().toISOString(),
            lastSyncedTab: res.tabTitle,
          }));
          showNotice(
            'success',
            `${res.createdTab ? `Tab "${res.tabTitle}" dibuat otomatis & ` : ''}${res.rowCount} kegiatan berhasil disinkronkan.`
          );
        } catch (err) {
          if (!handleAuthError(err)) {
            showNotice(
              'error',
              err instanceof Error ? err.message : 'Gagal menyinkronkan ke Google Sheets.'
            );
          }
        } finally {
          setIsSyncingSheets(false);
        }
      },
    });
  };

  const handleRequestLoadMonth = () => {
    const token = getAccessToken();
    if (!token) {
      showNotice('error', 'Silakan hubungkan akun Google Anda terlebih dahulu.');
      return;
    }
    if (!sheetsConfig.spreadsheetId) {
      setActiveTab('profil');
      showNotice('error', 'Pilih atau hubungkan file Spreadsheet di menu Profil & Sheets.');
      return;
    }

    const tabName = formatMonthlyTabName(selectedMonthKey);
    setPendingConfirm({
      title: `Muat Data dari Tab "${tabName}"?`,
      description: `Aplikasi akan mengambil daftar kegiatan dari tab "${tabName}" pada file "${sheetsConfig.spreadsheetName}" (menggantikan daftar lokal bulan ${tabName}) serta mengisi kolom profil yang masih kosong dari blok identitas sheet tanpa menimpa profil yang sudah Anda isi.`,
      confirmLabel: 'Muat dari Google Sheets',
      tone: 'primary',
      action: async () => {
        setIsSyncingSheets(true);
        try {
          const { entries: loadedEntries, profileFromSheet } =
            await loadMonthlyEntriesFromSheet(
              token,
              sheetsConfig.spreadsheetId,
              tabName,
              selectedMonthKey
            );

          const identityFields: Array<keyof EmployeeProfile> = [
            'nama',
            'nip',
            'pangkatGol',
            'jabatan',
            'unitKerja',
            'atasanNama',
            'atasanNip',
            'atasanJabatan',
          ];

          const filledProfileCount = identityFields.filter(
            (key) => !(profile[key] ?? '').trim() && Boolean((profileFromSheet[key] ?? '').trim())
          ).length;

          if (filledProfileCount > 0) {
            setProfile((prev) => {
              let changed = false;
              const next = { ...prev };
              for (const key of identityFields) {
                const sheetVal = (profileFromSheet[key] ?? '').trim();
                const localVal = (prev[key] ?? '').trim();
                if (!localVal && sheetVal) {
                  next[key] = sheetVal;
                  changed = true;
                }
              }
              return changed ? next : prev;
            });
          }

          if (loadedEntries.length === 0 && filledProfileCount === 0) {
            showNotice(
              'error',
              `Tab "${tabName}" belum memiliki baris kegiatan pada "${sheetsConfig.spreadsheetName}".`
            );
            return;
          }

          if (loadedEntries.length > 0) {
            // Preserve any unsynced offline queue changes for this month on top of loaded rows
            const monthQueued = syncQueueRef.current.filter(
              (q) => q.monthKey === selectedMonthKey
            );
            const mergedById = new Map<string, LckhEntry>();
            for (const entry of loadedEntries) {
              mergedById.set(entry.id, entry);
            }
            for (const qItem of monthQueued) {
              if (qItem.action === 'delete') {
                mergedById.delete(qItem.entryId);
              } else if (qItem.action === 'upsert' && qItem.entry) {
                mergedById.set(qItem.entry.id, qItem.entry);
              }
            }
            setEntries((prev) => [
              ...prev.filter((e) => !e.tanggal.startsWith(selectedMonthKey)),
              ...Array.from(mergedById.values()),
            ]);
          }

          if (loadedEntries.length > 0 && filledProfileCount > 0) {
            showNotice(
              'success',
              `${loadedEntries.length} kegiatan & ${filledProfileCount} kolom identitas profil dimuat dari tab "${tabName}".`
            );
          } else if (loadedEntries.length === 0 && filledProfileCount > 0) {
            showNotice(
              'success',
              `${filledProfileCount} kolom identitas profil diisi otomatis dari tab "${tabName}" (belum ada baris kegiatan).`
            );
          } else {
            showNotice('success', `${loadedEntries.length} kegiatan dimuat dari tab "${tabName}".`);
          }
        } catch (err) {
          if (!handleAuthError(err)) {
            showNotice(
              'error',
              err instanceof Error ? err.message : 'Gagal memuat data dari Google Sheets.'
            );
          }
        } finally {
          setIsSyncingSheets(false);
        }
      },
    });
  };

  const executePendingConfirm = async () => {
    if (!pendingConfirm) return;
    setConfirmLoading(true);
    try {
      await pendingConfirm.action();
    } finally {
      setConfirmLoading(false);
      setPendingConfirm(null);
    }
  };

  return (
    <div className="print-app-shell min-h-screen bg-slate-50 text-slate-900 pb-24 md:pb-10">
      {/* Compact 3-Zone Top Bar (Hidden on Print) */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('input')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <img
              src="/icon.svg"
              alt="Logo E-LCKH"
              className="h-7 w-7 rounded-lg"
            />
            <span className="text-base font-bold tracking-tight text-[#0F2942]">
              E-LCKH
            </span>
          </button>

          {/* Zone 2: Clean Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('input')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'input'
                  ? 'text-[#0F2942] font-semibold underline decoration-[#0D7A5F] decoration-2 underline-offset-8'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Harian
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rekap')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'rekap'
                  ? 'text-[#0F2942] font-semibold underline decoration-[#0D7A5F] decoration-2 underline-offset-8'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rekap & Cetak
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profil')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'profil'
                  ? 'text-[#0F2942] font-semibold underline decoration-[#0D7A5F] decoration-2 underline-offset-8'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Profil & Sheets
            </button>
          </nav>

          {/* Zone 3: Single Primary Action / Install */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            {activeTab !== 'rekap' && (
              <button
                type="button"
                onClick={() => setActiveTab('rekap')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163A5F] transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" />
                <span>Lihat Rekap & Cetak</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="print-main mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        {/* Inline Toast Feedback Banner */}
        {notice && (
          <div
            role="status"
            className={`no-print mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'input' && (
          <DailyInputView
            profile={profile}
            entries={entries}
            selectedMonthKey={selectedMonthKey}
            onChangeMonth={setSelectedMonthKey}
            onSaveEntry={handleSaveEntry}
            onRequestDeleteEntry={handleRequestDeleteEntry}
            onGoToProfile={() => setActiveTab('profil')}
            onGoToRekap={() => setActiveTab('rekap')}
            sheetsConfig={sheetsConfig}
            hasToken={hasToken}
            isOnline={isOnline}
            isLoggingIn={isLoggingIn}
            isSyncingSheets={isSyncingSheets}
            isFlushingQueue={isFlushingQueue}
            pendingQueue={syncQueue}
            onSignIn={handleSignIn}
            onRequestSyncMonth={handleRequestSyncMonth}
            onRequestLoadMonth={handleRequestLoadMonth}
            onManualSyncQueue={() => void flushSyncQueue({ manual: true })}
          />
        )}

        {activeTab === 'rekap' && (
          <RekapPrintView
            profile={profile}
            entries={entries}
            selectedMonthKey={selectedMonthKey}
            onChangeMonth={setSelectedMonthKey}
            onBackToInput={() => setActiveTab('input')}
          />
        )}

        {activeTab === 'profil' && (
          <ProfileSettingsView
            profile={profile}
            onUpdateProfile={setProfile}
            sheetsConfig={sheetsConfig}
            onUpdateSheetsConfig={setSheetsConfig}
            selectedMonthKey={selectedMonthKey}
            googleUser={googleUser}
            hasToken={hasToken}
            isOnline={isOnline}
            isLoggingIn={isLoggingIn}
            isSyncingSheets={isSyncingSheets}
            isFlushingQueue={isFlushingQueue}
            pendingQueueCount={syncQueue.length}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            driveFiles={driveFiles}
            isSearchingDrive={isSearchingDrive}
            onConnectByName={handleConnectByName}
            onListDriveFiles={handleListDriveFiles}
            onSelectDriveFile={handleSelectDriveFile}
            onRequestCreateSpreadsheet={handleRequestCreateSpreadsheet}
            onRequestSyncMonth={handleRequestSyncMonth}
            onRequestLoadMonth={handleRequestLoadMonth}
            onManualSyncQueue={() => void flushSyncQueue({ manual: true })}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (<= 15% cap combined with top bar) */}
      <nav
        aria-label="Navigasi utama"
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('input')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'input' ? 'text-[#0F2942] font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <ClipboardEdit className="h-5 w-5" />
            <span className="text-[11px] leading-none">Input Harian</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rekap')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'rekap' ? 'text-[#0F2942] font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            <Printer className="h-5 w-5" />
            <span className="text-[11px] leading-none">Rekap & Cetak</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profil')}
            className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'profil' ? 'text-[#0F2942] font-bold' : 'text-slate-500 font-medium'
            }`}
          >
            {hasToken ? (
              <FileSpreadsheet className="h-5 w-5 text-[#0D7A5F]" />
            ) : (
              <Settings className="h-5 w-5" />
            )}
            <span className="text-[11px] leading-none">Profil & Sheets</span>
          </button>
        </div>
      </nav>

      {/* Offline Status Banner */}
      <OfflineIndicator pendingCount={syncQueue.length} />

      {/* Explicit Confirmation Modal for Mutations & Deletions */}
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel}
        tone={pendingConfirm?.tone}
        loading={confirmLoading}
        onConfirm={executePendingConfirm}
        onCancel={() => {
          if (!confirmLoading) setPendingConfirm(null);
        }}
      />
    </div>
  );
}
