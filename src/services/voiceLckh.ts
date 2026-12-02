import { EmployeeProfile } from '../types/lckh';

export interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

export interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

export interface BrowserSpeechRecognitionResultList {
  length: number;
  [index: number]: BrowserSpeechRecognitionResult;
}

export interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: BrowserSpeechRecognitionResultList;
}

export interface BrowserSpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return undefined;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Gagal membaca data audio.'));
        return;
      }
      const commaIndex = reader.result.indexOf(',');
      resolve(commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal mengonversi rekaman audio.'));
    reader.readAsDataURL(blob);
  });
}

export interface VoiceFormatResult {
  status: 'formatted' | 'raw_fallback' | 'offline' | 'error';
  rawTranscript: string;
  uraian?: string;
  output?: string;
  volume?: number;
  satuan?: string;
  message: string;
  code?: string;
}

export async function formatVoiceWithGemini(params: {
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
  profile: EmployeeProfile;
}): Promise<VoiceFormatResult> {
  const cleanTranscript = (params.transcript || '').trim();

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (cleanTranscript) {
      return {
        status: 'offline',
        rawTranscript: cleanTranscript,
        message:
          'Perangkat sedang offline. Teks transkripsi mentah langsung diisikan ke Uraian Kegiatan agar dapat diedit dan disimpan manual.',
      };
    }
    return {
      status: 'error',
      rawTranscript: '',
      message:
        'Perangkat sedang offline sehingga rekaman audio tidak dapat dikirim ke server. Gunakan mode Dikte Langsung atau ketik manual.',
    };
  }

  try {
    const response = await fetch('/api/lckh/voice-format', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: cleanTranscript || undefined,
        audioBase64: params.audioBase64 || undefined,
        mimeType: params.mimeType || undefined,
        profile: {
          nama: params.profile.nama,
          nip: params.profile.nip,
          jabatan: params.profile.jabatan,
          unitKerja: params.profile.unitKerja,
        },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      code?: string;
      error?: string;
      rawTranscript?: string;
      uraian?: string;
      output?: string;
      volume?: number;
      satuan?: string;
    };

    const resolvedRaw = (data.rawTranscript ?? cleanTranscript).trim();

    if (response.ok && data.ok && data.uraian && data.output) {
      const hasSuggestedVol = typeof data.volume === 'number' && data.volume > 0;
      const suggestedSatuan = typeof data.satuan === 'string' ? data.satuan.trim() : '';
      const filledExtras = [
        hasSuggestedVol ? 'Volume' : '',
        suggestedSatuan ? 'Satuan' : '',
      ].filter(Boolean);

      return {
        status: 'formatted',
        rawTranscript: resolvedRaw,
        uraian: data.uraian.trim(),
        output: data.output.trim(),
        ...(hasSuggestedVol ? { volume: data.volume } : {}),
        ...(suggestedSatuan ? { satuan: suggestedSatuan } : {}),
        message:
          filledExtras.length > 0
            ? `Hasil suara dirapikan dengan bahasa lugas & terukur ke Uraian, Output, dan ${filledExtras.join(' & ')}. Silakan periksa atau ubah sebelum disimpan.`
            : 'Hasil suara dirapikan dengan bahasa lugas & terukur ke Uraian dan Output. Silakan periksa atau ubah sebelum disimpan.',
      };
    }

    if (resolvedRaw) {
      return {
        status: 'raw_fallback',
        rawTranscript: resolvedRaw,
        code: data.code,
        message:
          data.code === 'MISSING_API_KEY'
            ? 'API key Gemini belum dikonfigurasi. Hasil transkripsi mentah diisikan agar dapat Anda edit manual.'
            : data.error || 'Pemrosesan bahasa SKP tidak tersedia saat ini. Hasil transkripsi mentah diisikan untuk diedit manual.',
      };
    }

    return {
      status: 'error',
      rawTranscript: '',
      code: data.code,
      message: data.error || 'Gagal memproses rekaman suara.',
    };
  } catch {
    if (cleanTranscript) {
      return {
        status: 'raw_fallback',
        rawTranscript: cleanTranscript,
        message:
          'Tidak dapat menghubungi server perapian SKP. Hasil transkripsi mentah diisikan ke Uraian Kegiatan untuk diedit manual.',
      };
    }
    return {
      status: 'error',
      rawTranscript: '',
      message: 'Koneksi ke server terputus saat memproses rekaman audio. Silakan coba lagi atau ketik manual.',
    };
  }
}
