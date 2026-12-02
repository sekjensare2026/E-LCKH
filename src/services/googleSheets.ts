import { EmployeeProfile, LckhEntry, OfflineSyncQueueItem } from '../types/lckh';
import { formatTanggalSingkat } from '../utils/formatters';

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: Array<{
    sheetId: number;
    title: string;
  }>;
}

export interface LoadedMonthlySheetData {
  entries: LckhEntry[];
  profileFromSheet: Partial<EmployeeProfile>;
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      message = errJson?.error?.message || message;
    } catch {
      // ignore json parse error
    }
    if (res.status === 401) {
      throw new Error('AUTH_EXPIRED');
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function searchSpreadsheets(
  accessToken: string,
  nameQuery?: string
): Promise<DriveSpreadsheetFile[]> {
  const baseQuery = "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false";
  const escaped = nameQuery?.trim().replace(/'/g, "\\'");
  const q = escaped ? `${baseQuery} and name contains '${escaped}'` : baseQuery;

  const params = new URLSearchParams({
    q,
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = await handleApiResponse<{ files?: DriveSpreadsheetFile[] }>(res);
  return data.files ?? [];
}

export async function findSpreadsheetByName(
  accessToken: string,
  fileName: string
): Promise<DriveSpreadsheetFile | null> {
  const trimmed = fileName.trim();
  if (!trimmed) return null;

  const files = await searchSpreadsheets(accessToken, trimmed);
  if (files.length === 0) return null;

  const exactMatch = files.find(
    (f) => f.name.trim().toLowerCase() === trimmed.toLowerCase()
  );
  return exactMatch ?? files[0];
}

export async function createSpreadsheet(
  accessToken: string,
  title: string,
  initialTabName: string
): Promise<SpreadsheetMetadata> {
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title.trim() || 'E-LCKH Pegawai',
        locale: 'id_ID',
      },
      sheets: [
        {
          properties: {
            title: initialTabName,
          },
        },
      ],
    }),
  });

  const data = await handleApiResponse<{
    spreadsheetId: string;
    properties: { title: string };
    sheets: Array<{ properties: { sheetId: number; title: string } }>;
  }>(res);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties.title,
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
    })),
  };
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleApiResponse<{
    spreadsheetId: string;
    properties: { title: string };
    sheets?: Array<{ properties: { sheetId: number; title: string } }>;
  }>(res);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties.title,
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
    })),
  };
}

export async function ensureMonthlyTab(
  accessToken: string,
  spreadsheetId: string,
  tabName: string
): Promise<{ sheetId: number; created: boolean; title: string }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existing = meta.sheets.find(
    (s) => s.title.trim().toLowerCase() === tabName.trim().toLowerCase()
  );
  if (existing) {
    return { sheetId: existing.sheetId, created: false, title: existing.title };
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: tabName,
              },
            },
          },
        ],
      }),
    }
  );

  const batchResult = await handleApiResponse<{
    replies: Array<{ addSheet?: { properties: { sheetId: number; title: string } } }>;
  }>(res);

  const added = batchResult.replies?.[0]?.addSheet?.properties;
  return {
    sheetId: added?.sheetId ?? 0,
    created: true,
    title: added?.title ?? tabName,
  };
}

function escapeSheetName(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

interface TableHeaderMatch {
  headerIdx: number; // 0-based row index
  headerRow: string[];
  noCol: number;
  dateCol: number;
  uraianCol: number;
  outputCol: number;
  volCol: number;
  satuanCol: number;
  ketCol: number;
  isoCol: number;
  idCol: number;
  minCol: number;
  maxCol: number;
}

const NAMA_BULAN_LOWER = [
  'januari',
  'februari',
  'maret',
  'april',
  'mei',
  'juni',
  'juli',
  'agustus',
  'september',
  'oktober',
  'november',
  'desember',
];

function colIndexToLetter(colIdx: number): string {
  let temp = Math.max(0, colIdx) + 1;
  let letter = '';
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

function normalizeHeaderCell(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isNoHeaderCell(cell: unknown): boolean {
  const norm = normalizeHeaderCell(cell).replace(/\.$/, '');
  return norm === 'no' || norm === 'nomor';
}

function isUraianHeaderCell(cell: unknown): boolean {
  const norm = normalizeHeaderCell(cell);
  return norm.includes('uraian kegiatan') || norm === 'uraian';
}

function findTableHeader(rows: string[][]): TableHeaderMatch | null {
  let headerIdx = rows.findIndex(
    (r) => r.some(isNoHeaderCell) && r.some(isUraianHeaderCell)
  );

  // Fallback: look for explicit "Uraian Kegiatan / Tugas" if "No" header was phrased differently
  if (headerIdx === -1) {
    headerIdx = rows.findIndex((r) =>
      r.some((cell) => normalizeHeaderCell(cell).includes('uraian kegiatan'))
    );
  }

  if (headerIdx === -1) {
    return null;
  }

  const headerRow = rows[headerIdx].map((c) => String(c ?? ''));
  const normCells = headerRow.map(normalizeHeaderCell);

  const findIdx = (predicate: (norm: string, raw: string) => boolean): number =>
    normCells.findIndex((norm, idx) => predicate(norm, headerRow[idx]));

  const noCol = Math.max(0, findIdx((_, raw) => isNoHeaderCell(raw)));
  const uraianIdx = findIdx((_, raw) => isUraianHeaderCell(raw));
  const uraianCol = uraianIdx >= 0 ? uraianIdx : noCol + 2;

  const dateIdx = findIdx((norm) => norm.includes('tanggal') && !norm.includes('iso'));
  const dateCol = dateIdx >= 0 ? dateIdx : noCol + 1;

  const outputCol = findIdx(
    (norm) => norm.includes('output') || norm.includes('hasil kerja')
  );

  const volIdx = findIdx((norm) => norm.includes('volume') || norm === 'vol');
  const volCol =
    volIdx >= 0 ? volIdx : outputCol >= 0 ? outputCol + 1 : uraianCol + 1;

  const satuanIdx = findIdx((norm) => norm.includes('satuan'));
  const satuanCol = satuanIdx >= 0 ? satuanIdx : volCol + 1;

  const ketCol = findIdx((norm) => norm.includes('keterangan') || norm === 'ket');
  const isoCol = findIdx((norm) => norm.includes('tanggal iso'));
  const idCol = findIdx((norm) => norm === 'id' || norm.includes('id catatan'));

  const validCols = [
    noCol,
    dateCol,
    uraianCol,
    outputCol,
    volCol,
    satuanCol,
    ketCol,
    isoCol,
    idCol,
  ].filter((c) => c >= 0);

  const minCol = validCols.length > 0 ? Math.min(...validCols) : 0;
  const maxCol = Math.max(...validCols, headerRow.length - 1);

  return {
    headerIdx,
    headerRow,
    noCol,
    dateCol,
    uraianCol,
    outputCol,
    volCol,
    satuanCol,
    ketCol,
    isoCol,
    idCol,
    minCol,
    maxCol,
  };
}

function parseSheetDateToIso(
  rawIso: string,
  rawDateText: string,
  fallbackMonthKey: string
): string {
  const isoTrim = rawIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoTrim)) {
    return isoTrim;
  }

  const textTrim = rawDateText.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(textTrim)) {
    return textTrim;
  }

  const dmyMatch = textTrim.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  const indoMatch = textTrim
    .toLowerCase()
    .match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (indoMatch) {
    const monthIdx = NAMA_BULAN_LOWER.indexOf(indoMatch[2]);
    if (monthIdx >= 0) {
      const dd = indoMatch[1].padStart(2, '0');
      const mm = String(monthIdx + 1).padStart(2, '0');
      return `${indoMatch[3]}-${mm}-${dd}`;
    }
  }

  return `${fallbackMonthKey}-01`;
}

async function readSheetRows(
  accessToken: string,
  spreadsheetId: string,
  escapedTab: string
): Promise<string[][]> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${escapedTab}!A1:Z1000`)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleApiResponse<{ values?: string[][] }>(res);
  return data.values ?? [];
}

type IdentityProfileField =
  | 'nama'
  | 'nip'
  | 'pangkatGol'
  | 'jabatan'
  | 'unitKerja'
  | 'atasanNama'
  | 'atasanNip'
  | 'atasanJabatan';

interface DetectedIdentityCell {
  field: IdentityProfileField;
  rowIdx: number; // 0-based
  valueCol: number; // 0-based
  hasColonPrefix: boolean;
  value: string;
}

function matchIdentityLabel(rawCell: string): IdentityProfileField | null {
  const norm = rawCell
    .trim()
    .toLowerCase()
    .replace(/[:.]/g, '')
    .replace(/\s+/g, ' ');

  if (!norm || norm.length > 45) return null;

  if (norm.includes('pejabat penilai') || norm.includes('atasan')) {
    if (norm.includes('nip')) return 'atasanNip';
    if (norm.includes('jabatan')) return 'atasanJabatan';
    if (
      norm.includes('nama') ||
      norm === 'pejabat penilai' ||
      norm === 'atasan langsung'
    ) {
      return 'atasanNama';
    }
    return null;
  }

  if (norm === 'nama' || norm === 'nama pegawai' || norm === 'nama lengkap') {
    return 'nama';
  }
  if (norm === 'nip' || norm === 'nip pegawai') {
    return 'nip';
  }
  if (
    norm.includes('pangkat') ||
    norm.includes('gol ruang') ||
    norm.includes('golongan')
  ) {
    return 'pangkatGol';
  }
  if (norm === 'jabatan' || norm === 'jabatan pegawai') {
    return 'jabatan';
  }
  if (
    norm === 'unit kerja' ||
    norm === 'satuan kerja' ||
    norm === 'unit kerja / instansi' ||
    norm === 'unit kerja instansi'
  ) {
    return 'unitKerja';
  }

  return null;
}

function cleanIdentityValue(raw: string): string {
  const cleaned = raw.trim().replace(/^:\s*/, '').trim();
  if (!cleaned || cleaned === '-' || /^\.{2,}$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function detectIdentityCells(
  rows: string[][],
  maxRowIdx: number
): DetectedIdentityCell[] {
  const limit = Math.min(maxRowIdx, rows.length);
  const found = new Map<IdentityProfileField, DetectedIdentityCell>();

  for (let r = 0; r < limit; r++) {
    const row = rows[r];
    if (!row) continue;

    for (let c = 0; c < row.length; c++) {
      const field = matchIdentityLabel(String(row[c] ?? ''));
      if (!field || found.has(field)) continue;

      const nextRaw = String(row[c + 1] ?? '');
      const nextTrim = nextRaw.trim();

      let valueCol = c + 1;
      let hasColonPrefix = nextTrim.startsWith(':') || nextTrim === '';
      let rawVal = nextRaw;

      if (nextTrim === ':') {
        valueCol = c + 2;
        hasColonPrefix = false;
        rawVal = String(row[c + 2] ?? '');
      }

      // Guard against accidentally reading an adjacent label cell as value
      if (matchIdentityLabel(rawVal) !== null && !nextTrim.startsWith(':')) {
        continue;
      }

      found.set(field, {
        field,
        rowIdx: r,
        valueCol,
        hasColonPrefix,
        value: cleanIdentityValue(rawVal),
      });
    }
  }

  return Array.from(found.values());
}

function extractProfileFromDetectedCells(
  cells: DetectedIdentityCell[]
): Partial<EmployeeProfile> {
  const extracted: Partial<EmployeeProfile> = {};
  for (const cell of cells) {
    if (cell.value) {
      extracted[cell.field] = cell.value;
    }
  }
  return extracted;
}

function deduplicateEntriesById(entries: LckhEntry[]): LckhEntry[] {
  const byId = new Map<string, LckhEntry>();
  for (const entry of entries) {
    const key = entry.id.trim();
    if (!key) continue;
    const prev = byId.get(key);
    if (!prev || (entry.updatedAt || '') >= (prev.updatedAt || '')) {
      byId.set(key, entry);
    }
  }
  return Array.from(byId.values());
}

export async function syncMonthlyEntriesToSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  profile: EmployeeProfile,
  entries: LckhEntry[]
): Promise<{ tabTitle: string; rowCount: number; createdTab: boolean }> {
  const { sheetId, created, title: actualTabTitle } = await ensureMonthlyTab(
    accessToken,
    spreadsheetId,
    tabName
  );

  const uniqueEntries = deduplicateEntriesById(entries);
  const sorted = [...uniqueEntries].sort((a, b) => {
    if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
    return a.createdAt.localeCompare(b.createdAt);
  });

  const escapedTab = escapeSheetName(actualTabTitle);

  // Inspect existing tab rows first so we never overwrite kop or identity rows
  const existingRows = created
    ? []
    : await readSheetRows(accessToken, spreadsheetId, escapedTab);
  const existingHeader = findTableHeader(existingRows);

  if (existingHeader) {
    const dataStartRow = existingHeader.headerIdx + 2; // 1-based row immediately below table header
    const startColLetter = colIndexToLetter(existingHeader.minCol);
    const endColLetter = colIndexToLetter(existingHeader.maxCol);
    const rowWidth = existingHeader.maxCol - existingHeader.minCol + 1;

    const dataRows: (string | number)[][] = sorted.map((entry, idx) => {
      const row: (string | number)[] = Array(rowWidth).fill('');
      const setCell = (colIdx: number, val: string | number) => {
        if (colIdx >= existingHeader.minCol) {
          row[colIdx - existingHeader.minCol] = val;
        }
      };

      setCell(existingHeader.noCol, idx + 1);
      setCell(existingHeader.dateCol, formatTanggalSingkat(entry.tanggal));
      setCell(existingHeader.uraianCol, entry.uraian);
      if (existingHeader.outputCol >= 0) {
        setCell(existingHeader.outputCol, entry.output ?? '');
      }
      setCell(existingHeader.volCol, entry.volume);
      setCell(existingHeader.satuanCol, entry.satuan);
      if (existingHeader.ketCol >= 0) {
        setCell(existingHeader.ketCol, entry.keterangan ?? '');
      }
      if (existingHeader.isoCol >= 0) {
        setCell(existingHeader.isoCol, entry.tanggal);
      }
      if (existingHeader.idCol >= 0) {
        setCell(existingHeader.idCol, entry.id);
      }
      return row;
    });

    // Clear ONLY rows strictly below the detected table header row (never rows 1..header)
    const clearRange = `${escapedTab}!${startColLetter}${dataStartRow}:${endColLetter}1000`;
    const clearRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(clearRange)}:clear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );
    await handleApiResponse(clearRes);

    if (dataRows.length > 0) {
      const writeRange = `${escapedTab}!${startColLetter}${dataStartRow}`;
      const updateRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            range: writeRange,
            majorDimension: 'ROWS',
            values: dataRows,
          }),
        }
      );
      await handleApiResponse(updateRes);

      // Ensure text wrap and top vertical alignment on updated data rows only (rows below header)
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            requests: [
              {
                repeatCell: {
                  range: {
                    sheetId,
                    startRowIndex: existingHeader.headerIdx + 1,
                    endRowIndex: existingHeader.headerIdx + 1 + dataRows.length,
                    startColumnIndex: existingHeader.minCol,
                    endColumnIndex: existingHeader.maxCol + 1,
                  },
                  cell: {
                    userEnteredFormat: {
                      wrapStrategy: 'WRAP',
                      verticalAlignment: 'TOP',
                    },
                  },
                  fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
                },
              },
            ],
          }),
        }
      ).catch(() => {
        // Non-critical styling failure can be safely ignored
      });
    }

    // Keep existing identity block synchronized with non-empty local profile fields
    // without overwriting existing sheet identity values when local profile fields are empty
    const detectedIdentity = detectIdentityCells(existingRows, existingHeader.headerIdx);
    const identityValueUpdates = detectedIdentity
      .map((cell) => {
        const localValue = (profile[cell.field] ?? '').trim();
        if (!localValue || localValue === cell.value) {
          return null;
        }
        const formattedValue = cell.hasColonPrefix ? `: ${localValue}` : localValue;
        const targetRange = `${escapedTab}!${colIndexToLetter(cell.valueCol)}${cell.rowIdx + 1}`;
        return {
          range: targetRange,
          majorDimension: 'ROWS',
          values: [[formattedValue]],
        };
      })
      .filter((u): u is { range: string; majorDimension: string; values: string[][] } =>
        Boolean(u)
      );

    if (identityValueUpdates.length > 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: identityValueUpdates,
          }),
        }
      ).catch(() => {
        // Do not fail data sync if identity cell batchUpdate encounters a transient issue
      });
    }

    return {
      tabTitle: actualTabTitle,
      rowCount: sorted.length,
      createdTab: created,
    };
  }

  // Only when tab is newly created or has no existing table header at all:
  // Initialize clean Kop + Parallel Left/Right Identity Blocks + Blank Row + Table Header + Data Rows
  const hasTopContent = existingRows.some((r) => r.some((c) => String(c ?? '').trim() !== ''));
  const templateStartRow = hasTopContent ? existingRows.length + 2 : 1;

  const tableHeaderRow = [
    'No',
    'Hari / Tanggal',
    'Uraian Kegiatan / Tugas',
    'Output / Hasil Kerja',
    'Volume',
    'Satuan',
    'Keterangan',
    'Tanggal ISO',
    'ID',
  ];

  const mappedDataRows = sorted.map((entry, idx) => [
    idx + 1,
    formatTanggalSingkat(entry.tanggal),
    entry.uraian,
    entry.output ?? '',
    entry.volume,
    entry.satuan,
    entry.keterangan ?? '',
    entry.tanggal,
    entry.id,
  ]);

  const templateRows: (string | number)[][] = hasTopContent
    ? [tableHeaderRow, ...mappedDataRows]
    : [
        // Row 1: Instansi Induk
        ['KEMENTERIAN AGAMA REPUBLIK INDONESIA'],
        // Row 2: Kantor
        ['KANTOR KEMENTERIAN AGAMA KABUPATEN ENDE'],
        // Row 3: Alamat & Kontak Resmi
        ['Jln. Melati Ende Telp/Fax. (0381) 21538 Email : kabende@kemenag.go.id'],
        // Row 4: Spasi setelah garis kop
        [],
        // Row 5: Judul Laporan LCKH
        [`LAPORAN CAPAIAN KINERJA HARIAN (LCKH) - ${actualTabTitle.toUpperCase()}`],
        // Row 6: Spasi
        [],
        // Rows 7-11: Dua Blok Identitas Sejajar (Kiri: Pegawai B-C, Kanan: Pejabat Penilai D-E)
        [
          '',
          'Nama',
          `: ${profile.nama || '-'}`,
          'Nama Pejabat Penilai',
          `: ${profile.atasanNama || '-'}`,
        ],
        [
          '',
          'NIP',
          `: ${profile.nip || '-'}`,
          'NIP Pejabat Penilai',
          `: ${profile.atasanNip || '-'}`,
        ],
        [
          '',
          'Pangkat / Gol. Ruang',
          `: ${profile.pangkatGol || '-'}`,
          'Jabatan Pejabat Penilai',
          `: ${profile.atasanJabatan || '-'}`,
        ],
        ['', 'Jabatan', `: ${profile.jabatan || '-'}`],
        ['', 'Unit Kerja', `: ${profile.unitKerja || '-'}`],
        // Row 12: Baris kosong pemisah sebelum header tabel
        [],
        // Row 13: Header Tabel Kegiatan
        tableHeaderRow,
        // Row 14+: Baris Data Kegiatan
        ...mappedDataRows,
      ];

  const writeRange = `${escapedTab}!A${templateStartRow}`;
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: writeRange,
        majorDimension: 'ROWS',
        values: templateRows,
      }),
    }
  );
  await handleApiResponse(updateRes);

  const headerRow0Idx = hasTopContent ? templateStartRow - 1 : 12;
  const dataEndRow0Idx = headerRow0Idx + 1 + mappedDataRows.length;

  const columnWidthSpecs = [48, 155, 290, 210, 72, 96, 175];
  const dimensionRequests = columnWidthSpecs.map((pixelSize, colIdx) => ({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: colIdx,
        endIndex: colIdx + 1,
      },
      properties: { pixelSize },
      fields: 'pixelSize',
    },
  }));

  const styleRequests: Record<string, unknown>[] = [
    ...dimensionRequests,
    // Table header styling
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: headerRow0Idx,
          endRowIndex: headerRow0Idx + 1,
          startColumnIndex: 0,
          endColumnIndex: 7,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.06, green: 0.16, blue: 0.26 },
            textFormat: {
              bold: true,
              foregroundColor: { red: 1, green: 1, blue: 1 },
            },
            wrapStrategy: 'WRAP',
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,wrapStrategy,verticalAlignment)',
      },
    },
  ];

  if (mappedDataRows.length > 0) {
    styleRequests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: headerRow0Idx + 1,
          endRowIndex: dataEndRow0Idx,
          startColumnIndex: 0,
          endColumnIndex: 7,
        },
        cell: {
          userEnteredFormat: {
            wrapStrategy: 'WRAP',
            verticalAlignment: 'TOP',
          },
        },
        fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
      },
    });
  }

  if (!hasTopContent) {
    styleRequests.push(
      // Kop baris 1-3 & judul laporan baris 5 merged cleanly across A:G
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true, fontSize: 10 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: 2,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true, fontSize: 12 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: false, fontSize: 9 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment)',
        },
      },
      {
        updateBorders: {
          range: {
            sheetId,
            startRowIndex: 2,
            endRowIndex: 3,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          bottom: {
            style: 'DOUBLE',
            width: 2,
            color: { red: 0.06, green: 0.09, blue: 0.16 },
          },
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 4,
            endRowIndex: 5,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true, fontSize: 11 },
              horizontalAlignment: 'CENTER',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment)',
        },
      },
      // Merge ONLY the 3 right-side supervisor value cells (E7:G7, E8:G8, E9:G9) so values wrap cleanly
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 6,
            endRowIndex: 7,
            startColumnIndex: 4,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 7,
            endRowIndex: 8,
            startColumnIndex: 4,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      {
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: 8,
            endRowIndex: 9,
            startColumnIndex: 4,
            endColumnIndex: 7,
          },
          mergeType: 'MERGE_ALL',
        },
      },
      // Bold identity labels (Column B rows 7-11 & Column D rows 7-9)
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 6,
            endRowIndex: 11,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true },
              verticalAlignment: 'TOP',
            },
          },
          fields: 'userEnteredFormat(textFormat,verticalAlignment)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 6,
            endRowIndex: 9,
            startColumnIndex: 3,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true },
              verticalAlignment: 'TOP',
            },
          },
          fields: 'userEnteredFormat(textFormat,verticalAlignment)',
        },
      },
      // Enable text wrap on identity value cells (Column C rows 7-11 & Column E:G rows 7-9)
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 6,
            endRowIndex: 11,
            startColumnIndex: 2,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              wrapStrategy: 'WRAP',
              verticalAlignment: 'TOP',
            },
          },
          fields: 'userEnteredFormat(wrapStrategy,verticalAlignment)',
        },
      }
    );
  }

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: styleRequests,
      }),
    }
  ).catch(() => {
    // Non-critical styling failure can be safely ignored
  });

  return {
    tabTitle: actualTabTitle,
    rowCount: sorted.length,
    createdTab: created,
  };
}

export async function loadMonthlyEntriesFromSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  fallbackMonthKey: string
): Promise<LoadedMonthlySheetData> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existing = meta.sheets.find(
    (s) => s.title.trim().toLowerCase() === tabName.trim().toLowerCase()
  );
  if (!existing) {
    return { entries: [], profileFromSheet: {} };
  }

  const escapedTab = escapeSheetName(existing.title);
  const rows = await readSheetRows(accessToken, spreadsheetId, escapedTab);
  if (rows.length === 0) return { entries: [], profileFromSheet: {} };

  const header = findTableHeader(rows);
  const identityScanLimit = header ? header.headerIdx : Math.min(rows.length, 20);
  const detectedIdentity = detectIdentityCells(rows, identityScanLimit);
  const profileFromSheet = extractProfileFromDetectedCells(detectedIdentity);

  if (!header) {
    return { entries: [], profileFromSheet };
  }

  const startIdx = header.headerIdx + 1;
  const parsed: LckhEntry[] = [];

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    const uraian = String(row[header.uraianCol] ?? '').trim();
    if (!uraian) continue;

    // Skip any accidental total/footer label rows
    const noCellLower = String(row[header.noCol] ?? '').trim().toLowerCase();
    if (
      noCellLower.includes('jumlah') ||
      noCellLower.includes('total') ||
      uraian.toLowerCase().startsWith('jumlah total')
    ) {
      continue;
    }

    const output =
      header.outputCol >= 0 ? String(row[header.outputCol] ?? '').trim() : '';
    const rawVol = Number(row[header.volCol]);
    const volume = isNaN(rawVol) || rawVol <= 0 ? 1 : rawVol;
    const satuan = String(row[header.satuanCol] ?? 'Dokumen').trim() || 'Dokumen';
    const keterangan =
      header.ketCol >= 0 ? String(row[header.ketCol] ?? '').trim() : '';

    const rawIso = header.isoCol >= 0 ? String(row[header.isoCol] ?? '') : '';
    const rawDateText = String(row[header.dateCol] ?? '');
    const tanggal = parseSheetDateToIso(rawIso, rawDateText, fallbackMonthKey);

    const id =
      (header.idCol >= 0 ? String(row[header.idCol] ?? '').trim() : '') ||
      `sheet-${fallbackMonthKey}-${i}`;
    const nowIso = new Date().toISOString();

    parsed.push({
      id,
      tanggal,
      uraian,
      output,
      volume,
      satuan,
      keterangan,
      createdAt: nowIso,
      updatedAt: nowIso,
      syncStatus: 'synced',
    });
  }

  return { entries: deduplicateEntriesById(parsed), profileFromSheet };
}

/**
 * Safely merges queued offline changes (upsert / delete) into a monthly Google Sheets tab
 * using each activity's unique ID so neither existing rows nor newly queued rows duplicate.
 */
export async function syncQueuedMonthChangesToSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  fallbackMonthKey: string,
  profile: EmployeeProfile,
  queueItems: OfflineSyncQueueItem[]
): Promise<{ tabTitle: string; rowCount: number; createdTab: boolean; syncedEntryIds: string[] }> {
  const existing = await loadMonthlyEntriesFromSheet(
    accessToken,
    spreadsheetId,
    tabName,
    fallbackMonthKey
  );

  const mergedById = new Map<string, LckhEntry>();
  for (const item of existing.entries) {
    mergedById.set(item.id, item);
  }

  const orderedQueue = [...queueItems].sort((a, b) =>
    a.queuedAt.localeCompare(b.queuedAt)
  );

  for (const qItem of orderedQueue) {
    if (qItem.action === 'delete') {
      mergedById.delete(qItem.entryId);
    } else if (qItem.action === 'upsert' && qItem.entry) {
      mergedById.set(qItem.entry.id, {
        ...qItem.entry,
        syncStatus: 'synced',
        syncError: undefined,
      });
    }
  }

  const result = await syncMonthlyEntriesToSheet(
    accessToken,
    spreadsheetId,
    tabName,
    profile,
    Array.from(mergedById.values())
  );

  return {
    ...result,
    syncedEntryIds: orderedQueue.map((item) => item.entryId),
  };
}
