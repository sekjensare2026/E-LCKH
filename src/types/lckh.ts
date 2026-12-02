export interface EmployeeProfile {
  nama: string;
  nip: string;
  jabatan: string;
  pangkatGol: string;
  unitKerja: string;
  kota: string;
  atasanNama: string;
  atasanNip: string;
  atasanJabatan: string;
}

export type EntrySyncStatus = 'synced' | 'pending' | 'error';

export interface LckhEntry {
  id: string;
  tanggal: string; // YYYY-MM-DD
  uraian: string;
  output?: string; // Output / Hasil Kerja (deskripsi hasil akhir)
  volume: number;
  satuan: string;
  keterangan?: string; // Keterangan tambahan (opsional)
  createdAt: string;
  updatedAt: string;
  syncStatus?: EntrySyncStatus;
  syncError?: string;
}

export interface OfflineSyncQueueItem {
  entryId: string;
  monthKey: string; // YYYY-MM
  action: 'upsert' | 'delete';
  entry?: LckhEntry;
  queuedAt: string;
  lastError?: string;
}

export interface SheetsConfig {
  spreadsheetName: string;
  spreadsheetId: string;
  lastSyncedAt: string | null;
  lastSyncedTab: string | null;
}

export type AppTab = 'input' | 'rekap' | 'profil';
