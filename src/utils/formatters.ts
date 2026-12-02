import type { EmployeeProfile } from '../types/lckh';

const NAMA_BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKeyFromDate(dateIso: string): string {
  if (!dateIso || dateIso.length < 7) {
    return getTodayISO().slice(0, 7);
  }
  return dateIso.slice(0, 7);
}

export function formatMonthlyTabName(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  if (isNaN(year) || isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return monthKey;
  }
  return `${NAMA_BULAN[monthIdx]} ${year}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatTanggalIndonesia(dateIso: string, withDayName = true): string {
  if (!dateIso) return '-';
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateIso;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const bulan = NAMA_BULAN[m - 1] ?? '';
  if (!withDayName) {
    return `${d} ${bulan} ${y}`;
  }
  const hari = NAMA_HARI[dt.getDay()] ?? '';
  return `${hari}, ${d} ${bulan} ${y}`;
}

export function formatTanggalSingkat(dateIso: string): string {
  if (!dateIso) return '-';
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateIso;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const hari = NAMA_HARI[dt.getDay()] ?? '';
  return `${hari}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export function getSignatureDateFormatted(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (isNaN(y) || isNaN(m)) return formatTanggalIndonesia(getTodayISO(), false);
  const lastDay = new Date(y, m, 0).getDate();
  const bulan = NAMA_BULAN[m - 1] ?? '';
  return `${lastDay} ${bulan} ${y}`;
}

export const PANGKAT_GOL_OPTIONS = [
  'Juru Muda / I.a',
  'Juru Muda Tk. I / I.b',
  'Juru / I.c',
  'Juru Tk. I / I.d',
  'Pengatur Muda / II.a',
  'Pengatur Muda Tk. I / II.b',
  'Pengatur / II.c',
  'Pengatur Tk. I / II.d',
  'Penata Muda / III.a',
  'Penata Muda Tk. I / III.b',
  'Penata / III.c',
  'Penata Tk. I / III.d',
  'Pembina / IV.a',
  'Pembina Tk. I / IV.b',
  'Pembina Utama Muda / IV.c',
  'Pembina Utama Madya / IV.d',
  'Pembina Utama / IV.e',
  'PPPK Golongan V',
  'PPPK Golongan VII',
  'PPPK Golongan IX',
  'PPPK Golongan X',
  'Tenaga Non-ASN / Kontrak',
];

export const SATUAN_PRESETS = [
  'Dokumen',
  'Kegiatan',
  'Laporan',
  'Berkas',
  'Pertemuan',
  'Surat',
  'Jam',
  'Data',
  'Paket',
];

export const DEFAULT_LEFT_SIGNER_TITLE =
  'Kepala Kantor Kementerian Agama Kabupaten Ende';

export function getLeftSignerTitle(profile: EmployeeProfile): string {
  return profile.atasanJabatan?.trim() || DEFAULT_LEFT_SIGNER_TITLE;
}
