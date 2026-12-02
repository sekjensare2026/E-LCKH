import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { EmployeeProfile, LckhEntry } from '../types/lckh';
import {
  formatTanggalSingkat,
  getLeftSignerTitle,
} from './formatters';

const KEMENAG_LOGO_PATH = '/assets/aistudio/Kementerian_Agama_new_logo__2__f9b3eec1.png';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 256;
        canvas.height = img.naturalHeight || 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function downloadLckhPdf(
  profile: EmployeeProfile,
  monthlyEntries: LckhEntry[],
  monthLabel: string,
  signatureDateText: string
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 186mm

  // 1. Official Kemenag Logo + Kop Surat
  const logoDataUrl = await loadImageAsDataUrl(KEMENAG_LOGO_PATH);
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', marginX + 2, 10.5, 18, 18);
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('KEMENTERIAN AGAMA REPUBLIK INDONESIA', pageWidth / 2, 15, {
    align: 'center',
  });

  doc.setFontSize(11.5);
  doc.text('KANTOR KEMENTERIAN AGAMA KABUPATEN ENDE', pageWidth / 2, 20.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Jln. Melati Ende Telp/Fax. (0381) 21538 Email : kabende@kemenag.go.id',
    pageWidth / 2,
    25.5,
    {
      align: 'center',
    }
  );

  const ruleY = 30.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setLineWidth(0.25);
  doc.line(marginX, ruleY + 1.1, pageWidth - marginX, ruleY + 1.1);

  // 2. Judul Dokumen LCKH
  let cursorY = ruleY + 7.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('LAPORAN CAPAIAN KINERJA HARIAN (LCKH)', pageWidth / 2, cursorY, {
    align: 'center',
  });
  cursorY += 5;
  doc.setFontSize(9.5);
  doc.text(`BULAN : ${monthLabel.toUpperCase()}`, pageWidth / 2, cursorY, {
    align: 'center',
  });

  // 3. Identitas Pegawai
  cursorY += 7.5;
  const identityRows: Array<[string, string]> = [
    ['Nama', profile.nama || '........................................'],
    ['NIP', profile.nip || '........................................'],
    ['Pangkat / Gol. Ruang', profile.pangkatGol || '........................................'],
    ['Jabatan', profile.jabatan || '........................................'],
  ];
  if (profile.unitKerja?.trim()) {
    identityRows.push(['Unit Kerja', profile.unitKerja.trim()]);
  }

  doc.setFontSize(9.5);
  for (const [label, value] of identityRows) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, marginX, cursorY);
    doc.text(':', marginX + 42, cursorY);
    doc.setFont('helvetica', label === 'Nama' ? 'bold' : 'normal');
    const wrappedVal = doc.splitTextToSize(value, contentWidth - 46);
    doc.text(wrappedVal, marginX + 46, cursorY);
    cursorY += Math.max(1, wrappedVal.length) * 4.8;
  }

  cursorY += 2.5;

  // 4. Tabel Kegiatan
  const tableBody =
    monthlyEntries.length === 0
      ? [
          [
            {
              content: `Belum ada catatan kegiatan pada bulan ${monthLabel}.`,
              colSpan: 7,
              styles: { halign: 'center' as const, textColor: [100, 116, 139] as [number, number, number] },
            },
          ],
        ]
      : monthlyEntries.map((item, idx) => [
          String(idx + 1),
          formatTanggalSingkat(item.tanggal),
          item.uraian,
          item.output?.trim() || '-',
          String(item.volume),
          item.satuan,
          item.keterangan?.trim() || '-',
        ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, top: 12, bottom: 14 },
    head: [
      [
        'No.',
        'Hari / Tanggal',
        'Uraian Kegiatan / Tugas',
        'Output / Hasil Kerja',
        'Volume',
        'Satuan',
        'Keterangan',
      ],
    ],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.25,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'left',
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 28, halign: 'left' },
      2: { cellWidth: 50, halign: 'left' },
      3: { cellWidth: 38, halign: 'left' },
      4: { cellWidth: 15, halign: 'center' },
      5: { cellWidth: 18, halign: 'left' },
      6: { cellWidth: 27, halign: 'left' },
    },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  let sigY = (lastTable?.finalY ?? cursorY) + 10;

  const leftSignerTitle = getLeftSignerTitle(profile);
  const atasanJabatanLines = doc.splitTextToSize(leftSignerTitle, 78);
  const rightDateLines = doc.splitTextToSize(
    `${profile.kota?.trim() || 'Ende'}, ${signatureDateText}`,
    75
  );
  const maxHeaderLines = Math.max(
    1 + atasanJabatanLines.length,
    rightDateLines.length + 1
  );
  const signatureGap = 18; // Standard proportional vertical space for signature
  const blockTotalHeight = maxHeaderLines * 4.6 + signatureGap + 12;

  // Ensure signature block fits cleanly on page without breaking
  if (sigY + blockTotalHeight > pageHeight - 12) {
    doc.addPage();
    sigY = 20;
  }

  // 5. Blok Tanda Tangan Sejajar Horizontal dengan Jarak Standar yang Rapi
  const leftSigX = marginX + 4;
  const rightSigX = marginX + contentWidth / 2 + 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Mengetahui,', leftSigX, sigY);
  doc.text(atasanJabatanLines, leftSigX, sigY + 4.8);

  doc.text(rightDateLines, rightSigX, sigY);
  doc.text('Yang Melaporkan,', rightSigX, sigY + rightDateLines.length * 4.8);

  const nameY = sigY + maxHeaderLines * 4.6 + signatureGap;

  const atasanNama = profile.atasanNama?.trim() || '........................................';
  const pegawaiNama = profile.nama?.trim() || '........................................';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(atasanNama, leftSigX, nameY);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.25);
  doc.line(leftSigX, nameY + 0.8, leftSigX + doc.getTextWidth(atasanNama), nameY + 0.8);

  doc.text(pegawaiNama, rightSigX, nameY);
  doc.line(rightSigX, nameY + 0.8, rightSigX + doc.getTextWidth(pegawaiNama), nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`NIP. ${profile.atasanNip?.trim() || '................................'}`, leftSigX, nameY + 5);
  doc.text(`NIP. ${profile.nip?.trim() || '................................'}`, rightSigX, nameY + 5);

  doc.save(`LCKH_${monthLabel.replace(/\s+/g, '_')}.pdf`);
}

export function openStandalonePrintWindow(
  profile: EmployeeProfile,
  monthlyEntries: LckhEntry[],
  monthLabel: string,
  signatureDateText: string
): boolean {
  const printWin = window.open('', '_blank');
  if (!printWin) {
    return false;
  }

  const origin = window.location.origin;
  const logoUrl = `${origin}${KEMENAG_LOGO_PATH}`;
  const leftSignerTitle = getLeftSignerTitle(profile);

  const rowsHtml =
    monthlyEntries.length === 0
      ? `<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748b;">Belum ada catatan kegiatan pada bulan ${escapeHtml(
          monthLabel
        )}.</td></tr>`
      : monthlyEntries
          .map(
            (item, idx) => `
          <tr>
            <td style="text-align:center;font-family:monospace;">${idx + 1}</td>
            <td style="white-space:nowrap;">${escapeHtml(formatTanggalSingkat(item.tanggal))}</td>
            <td style="white-space:pre-wrap;">${escapeHtml(item.uraian)}</td>
            <td style="white-space:pre-wrap;">${escapeHtml(item.output?.trim() || '-')}</td>
            <td style="text-align:center;font-family:monospace;">${escapeHtml(String(item.volume))}</td>
            <td>${escapeHtml(item.satuan)}</td>
            <td style="white-space:pre-wrap;">${escapeHtml(item.keterangan?.trim() || '-')}</td>
          </tr>`
          )
          .join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>LCKH - ${escapeHtml(monthLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Plus Jakarta Sans", Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 16px;
      font-size: 12.5px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid #e2e8f0;
    }
    .btn {
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
    }
    .btn-primary {
      background: #0f2942;
      border-color: #0f2942;
      color: #ffffff;
    }
    .sheet {
      max-width: 790px;
      margin: 0 auto;
    }
    .kop {
      display: grid;
      grid-template-columns: 72px 1fr 72px;
      align-items: center;
      gap: 14px;
      border-bottom: 3px double #0f172a;
      padding-bottom: 12px;
    }
    .kop img {
      width: 68px;
      height: 68px;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    .kop-text { text-align: center; line-height: 1.25; }
    .kop-text p { margin: 0; }
    .kop-ministry { font-size: 11.5px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .kop-office { font-size: 15px; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; margin-top: 2px; }
    .kop-contact { font-size: 11px; font-weight: 500; color: #334155; margin-top: 3px; line-height: 1.3; }
    .title-block { text-align: center; margin-top: 14px; }
    .title-block h1 { font-size: 15px; font-weight: 700; margin: 0; text-transform: uppercase; letter-spacing: 0.02em; }
    .title-block p { font-size: 13px; font-weight: 600; margin: 2px 0 0; }
    .identity { margin-top: 16px; font-size: 12.5px; }
    .id-row { display: grid; grid-template-columns: 165px 12px 1fr; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
    thead { display: table-header-group; }
    th, td { border: 1px solid #1e293b; padding: 6px 8px; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; text-align: left; }
    tr { page-break-inside: avoid; }
    .signatures {
      display: grid;
      grid-template-columns: 1fr 1fr;
      column-gap: 32px;
      margin-top: 32px;
      font-size: 12.5px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-col-left {
      padding-left: 8px;
    }
    .sig-col-right {
      padding-left: 24px;
    }
    .signature-gap {
      height: 60px;
    }
    .sig-name { font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
    .sig-nip { font-family: monospace; font-size: 11.5px; margin-top: 2px; }
    @media print {
      body { padding: 0; }
      .toolbar { display: none !important; }
      .sheet { max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.close()">Tutup</button>
    <button class="btn btn-primary" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  <div class="sheet">
    <div class="kop">
      <div><img src="${escapeHtml(logoUrl)}" alt="Logo Kementerian Agama" /></div>
      <div class="kop-text">
        <p class="kop-ministry">KEMENTERIAN AGAMA REPUBLIK INDONESIA</p>
        <p class="kop-office">KANTOR KEMENTERIAN AGAMA KABUPATEN ENDE</p>
        <p class="kop-contact">Jln. Melati Ende Telp/Fax. (0381) 21538 Email : kabende@kemenag.go.id</p>
      </div>
      <div></div>
    </div>

    <div class="title-block">
      <h1>LAPORAN CAPAIAN KINERJA HARIAN (LCKH)</h1>
      <p>BULAN : ${escapeHtml(monthLabel.toUpperCase())}</p>
    </div>

    <div class="identity">
      <div class="id-row"><span>Nama</span><span>:</span><strong>${escapeHtml(profile.nama || '........................................')}</strong></div>
      <div class="id-row"><span>NIP</span><span>:</span><span style="font-family:monospace;">${escapeHtml(profile.nip || '........................................')}</span></div>
      <div class="id-row"><span>Pangkat / Gol. Ruang</span><span>:</span><span>${escapeHtml(profile.pangkatGol || '........................................')}</span></div>
      <div class="id-row"><span>Jabatan</span><span>:</span><span>${escapeHtml(profile.jabatan || '........................................')}</span></div>
      ${profile.unitKerja?.trim() ? `<div class="id-row"><span>Unit Kerja</span><span>:</span><span>${escapeHtml(profile.unitKerja.trim())}</span></div>` : ''}
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:36px;text-align:center;">No.</th>
          <th style="width:118px;">Hari / Tanggal</th>
          <th>Uraian Kegiatan / Tugas</th>
          <th style="width:155px;">Output / Hasil Kerja</th>
          <th style="width:56px;text-align:center;">Volume</th>
          <th style="width:70px;">Satuan</th>
          <th style="width:105px;">Keterangan</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="signatures">
      <div class="sig-col-left">
        <div>Mengetahui,</div>
        <div>${escapeHtml(leftSignerTitle)}</div>
      </div>
      <div class="sig-col-right">
        <div>${escapeHtml(profile.kota?.trim() || 'Ende')}, ${escapeHtml(signatureDateText)}</div>
        <div>Yang Melaporkan,</div>
      </div>

      <div class="signature-gap" aria-hidden="true"></div>
      <div class="signature-gap" aria-hidden="true"></div>

      <div class="sig-col-left">
        <div class="sig-name">${escapeHtml(profile.atasanNama || '........................................')}</div>
        <div class="sig-nip">NIP. ${escapeHtml(profile.atasanNip || '................................')}</div>
      </div>
      <div class="sig-col-right">
        <div class="sig-name">${escapeHtml(profile.nama || '........................................')}</div>
        <div class="sig-nip">NIP. ${escapeHtml(profile.nip || '................................')}</div>
      </div>
    </div>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { window.print(); } catch (e) {}
      }, 300);
    });
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  return true;
}
