import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/x-m4a',
  'audio/m4a',
  'audio/flac',
]);

const MAX_AUDIO_BASE64_CHARS = 14 * 1024 * 1024;
const MAX_TRANSCRIPT_CHARS = 6000;

interface VoiceFormatRequestBody {
  transcript?: unknown;
  audioBase64?: unknown;
  mimeType?: unknown;
  profile?: {
    nama?: unknown;
    nip?: unknown;
    jabatan?: unknown;
    unitKerja?: unknown;
  };
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeAudioMimeType(raw: unknown): string {
  if (typeof raw !== 'string') return 'audio/webm';
  const base = raw.split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIME_TYPES.has(base)) {
    if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
    if (base === 'audio/mp3') return 'audio/mpeg';
    if (base === 'audio/x-wav') return 'audio/wav';
    return base;
  }
  return '';
}

function isValidBase64Audio(data: string): boolean {
  if (!data || data.length > MAX_AUDIO_BASE64_CHARS) return false;
  return /^[A-Za-z0-9+/=]+$/.test(data);
}

function getConfiguredGeminiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return '';
  return key;
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getConfiguredGeminiKey()),
    });
  });

  app.post('/api/lckh/voice-format', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as VoiceFormatRequestBody;

    const inputTranscript = sanitizeText(body.transcript, MAX_TRANSCRIPT_CHARS);
    const rawAudioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const normalizedMimeType = normalizeAudioMimeType(body.mimeType);

    if (!inputTranscript && !rawAudioBase64) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        error: 'Kirimkan rekaman audio atau teks transkripsi terlebih dahulu.',
      });
      return;
    }

    if (rawAudioBase64) {
      if (!normalizedMimeType) {
        res.status(400).json({
          ok: false,
          code: 'UNSUPPORTED_AUDIO',
          error: 'Format audio tidak didukung untuk transkripsi.',
          rawTranscript: inputTranscript,
        });
        return;
      }
      if (!isValidBase64Audio(rawAudioBase64)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_AUDIO_DATA',
          error: 'Ukuran atau format data audio tidak valid (maksimal ~10 MB).',
          rawTranscript: inputTranscript,
        });
        return;
      }
    }

    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error: 'Layanan pengolahan bahasa SKP belum aktif karena API key Gemini belum dikonfigurasi.',
        rawTranscript: inputTranscript,
      });
      return;
    }

    const profileNama = sanitizeText(body.profile?.nama, 150);
    const profileNip = sanitizeText(body.profile?.nip, 40);
    const profileJabatan = sanitizeText(body.profile?.jabatan, 200);
    const profileUnitKerja = sanitizeText(body.profile?.unitKerja, 200);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    let workingTranscript = inputTranscript;

    try {
      if (rawAudioBase64 && !workingTranscript) {
        const transcribeResponse = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMimeType,
                  data: rawAudioBase64,
                },
              },
              {
                text: 'Transkripsikan rekaman suara berbahasa Indonesia berikut secara akurat kata demi kata. Kembalikan hanya teks hasil transkripsi tanpa penjelasan tambahan.',
              },
            ],
          },
        });

        workingTranscript = (transcribeResponse.text || '').trim();
        if (!workingTranscript) {
          res.status(422).json({
            ok: false,
            code: 'EMPTY_TRANSCRIPT',
            error: 'Suara tidak terdeteksi dengan jelas. Coba rekam ulang di tempat yang lebih tenang.',
            rawTranscript: '',
          });
          return;
        }
      }

      const profileContextParts = [
        profileNama ? `Nama Pegawai: ${profileNama}` : '',
        profileNip ? `NIP: ${profileNip}` : '',
        profileJabatan ? `Jabatan: ${profileJabatan}` : '',
        profileUnitKerja ? `Unit Kerja: ${profileUnitKerja}` : '',
      ].filter(Boolean);

      const profileContext =
        profileContextParts.length > 0
          ? profileContextParts.join('\n')
          : 'Jabatan/Unit Kerja belum diisi (gunakan istilah administrasi ASN/Kementerian Agama secara umum).';

      const formatResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Konteks Profil Pegawai:\n${profileContext}\n\nCatatan Lisan / Transkripsi Kegiatan:\n"""\n${workingTranscript}\n"""\n\nOlahlah catatan lisan di atas menjadi entri laporan LCKH yang jelas, sederhana, lugas, komunikatif, dan terukur sesuai profil/jabatan pegawai.`,
        config: {
          systemInstruction:
            'Anda adalah asisten penyusunan Laporan Capaian Kinerja Harian (LCKH) instansi pemerintah Indonesia (khususnya Kementerian Agama). ' +
            'Ubah ucapan atau catatan lisan pegawai menjadi kalimat laporan kerja yang jelas, sederhana, lugas, komunikatif, tidak bertele-tele, dan memenuhi kaidah bahasa Indonesia baku instansi.\n\n' +
            'Ketentuan setiap kolom:\n' +
            '1. "uraian": Kalimat kerja aktif yang lugas, padat, dan langsung menyebut inti pekerjaan, objek, serta detail rinciannya sesuai jabatan/unit kerja pegawai (contoh: "Menyusun rekapitulasi laporan keuangan bulanan dan memeriksa kelengkapan berkas SPJ", "Mengikuti rapat koordinasi evaluasi program kerja bersama tim"). Hilangkan kata ganti orang pertama ("saya", "aku") serta kata pengisi lisan ("tadi pagi", "terus", "kayaknya", "nah").\n' +
            '2. "output": Deskripsi target/hasil nyata yang konkret dan terukur diawali nominalisasi baku (contoh: "Tersusunnya 1 laporan keuangan bulanan yang terverifikasi", "Terlaksananya 1 kegiatan rapat koordinasi dan tersusunnya notula"). Cantumkan ukuran/kuantitas bila disebutkan.\n' +
            '3. "volume": Isi dengan angka kuantitas pekerjaan (bilangan positif, misal 1, 2, 15) HANYA jika kuantitas/jumlah disebutkan atau tersirat jelas dalam ucapan (misal "tiga berkas" -> 3, "dua surat" -> 2). Jika jumlah tidak disebutkan dalam ucapan, isi dengan 0.\n' +
            '4. "satuan": Isi dengan satuan hasil kerja yang tepat dan baku sesuai ketentuan instansi (utamakan istilah seperti: Dokumen, Berkas, Kegiatan, Pertemuan, Laporan, Surat, Jam, Data, Paket) apabila jenis satuannya jelas dari ucapan; gunakan huruf kapital di awal kata. Jika tidak dapat ditentukan, isi string kosong "".\n' +
            '5. Jangan mengarang fakta, angka, atau lokasi di luar catatan lisan dan profil pegawai.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              uraian: {
                type: Type.STRING,
                description:
                  'Kalimat uraian kegiatan yang jelas, sederhana, lugas, komunikatif, baku, dan relevan dengan jabatan/unit kerja.',
              },
              output: {
                type: Type.STRING,
                description:
                  'Deskripsi target/output hasil kerja nyata yang konkret dan terukur (mis. Tersusunnya..., Terlaksananya...).',
              },
              volume: {
                type: Type.NUMBER,
                description:
                  'Angka kuantitas hasil kerja jika disebutkan dalam ucapan (mis. 1, 2, 5), atau 0 jika tidak disebutkan.',
              },
              satuan: {
                type: Type.STRING,
                description:
                  'Satuan ukuran hasil kerja yang baku (mis. Dokumen, Berkas, Kegiatan, Pertemuan, Laporan, Surat), atau string kosong jika tidak jelas.',
              },
            },
            required: ['uraian', 'output', 'volume', 'satuan'],
          },
        },
      });

      const rawJsonText = (formatResponse.text || '').trim();
      const parsed = JSON.parse(rawJsonText) as {
        uraian?: unknown;
        output?: unknown;
        volume?: unknown;
        satuan?: unknown;
      };
      const formattedUraian = typeof parsed.uraian === 'string' ? parsed.uraian.trim() : '';
      const formattedOutput = typeof parsed.output === 'string' ? parsed.output.trim() : '';
      const parsedVolume =
        typeof parsed.volume === 'number' &&
        Number.isFinite(parsed.volume) &&
        parsed.volume > 0 &&
        parsed.volume <= 100000
          ? Math.round(parsed.volume * 100) / 100
          : undefined;
      const parsedSatuan =
        typeof parsed.satuan === 'string' ? parsed.satuan.trim().slice(0, 40) : '';

      if (!formattedUraian || !formattedOutput) {
        res.status(502).json({
          ok: false,
          code: 'GEMINI_EMPTY_OUTPUT',
          error: 'Hasil pemrosesan AI tidak lengkap. Teks transkripsi mentah tetap dimuat untuk diedit manual.',
          rawTranscript: workingTranscript,
        });
        return;
      }

      res.json({
        ok: true,
        rawTranscript: workingTranscript,
        uraian: formattedUraian,
        output: formattedOutput,
        ...(parsedVolume !== undefined ? { volume: parsedVolume } : {}),
        ...(parsedSatuan ? { satuan: parsedSatuan } : {}),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error('[voice-format] Gemini processing error:', message);
      res.status(502).json({
        ok: false,
        code: 'GEMINI_ERROR',
        error: 'Gagal merapikan teks dengan layanan AI. Teks transkripsi mentah tetap dapat diedit manual.',
        rawTranscript: workingTranscript,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`E-LCKH server listening on http://${HOST}:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start E-LCKH server:', err);
  process.exit(1);
});
