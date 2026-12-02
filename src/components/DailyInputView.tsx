import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudDownload,
  CloudOff,
  CloudUpload,
  FileText,
  Loader2,
  Mic,
  Minus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import {
  EmployeeProfile,
  LckhEntry,
  OfflineSyncQueueItem,
  SheetsConfig,
} from '../types/lckh';
import {
  SATUAN_PRESETS,
  formatMonthlyTabName,
  formatTanggalIndonesia,
  formatTanggalSingkat,
  getMonthKeyFromDate,
  getTodayISO,
  shiftMonthKey,
} from '../utils/formatters';
import {
  BrowserSpeechRecognition,
  blobToBase64,
  formatVoiceWithGemini,
  getSpeechRecognitionConstructor,
  isMediaRecorderSupported,
  isSpeechRecognitionSupported,
  pickSupportedAudioMimeType,
} from '../services/voiceLckh';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DailyInputViewProps {
  profile: EmployeeProfile;
  entries: LckhEntry[];
  selectedMonthKey: string;
  onChangeMonth: (monthKey: string) => void;
  onSaveEntry: (entry: Omit<LckhEntry, 'id' | 'createdAt' | 'updatedAt'>, editingId?: string) => void;
  onRequestDeleteEntry: (entry: LckhEntry) => void;
  onGoToProfile: () => void;
  onGoToRekap: () => void;
  sheetsConfig: SheetsConfig;
  hasToken: boolean;
  isOnline: boolean;
  isLoggingIn: boolean;
  isSyncingSheets: boolean;
  isFlushingQueue: boolean;
  pendingQueue: OfflineSyncQueueItem[];
  onSignIn: () => void;
  onRequestSyncMonth: () => void;
  onRequestLoadMonth: () => void;
  onManualSyncQueue: () => void;
}

export const DailyInputView: React.FC<DailyInputViewProps> = ({
  profile,
  entries,
  selectedMonthKey,
  onChangeMonth,
  onSaveEntry,
  onRequestDeleteEntry,
  onGoToProfile,
  onGoToRekap,
  sheetsConfig,
  hasToken,
  isOnline,
  isLoggingIn,
  isSyncingSheets,
  isFlushingQueue,
  pendingQueue,
  onSignIn,
  onRequestSyncMonth,
  onRequestLoadMonth,
  onManualSyncQueue,
}) => {
  const [tanggal, setTanggal] = useState<string>(getTodayISO());
  const [uraian, setUraian] = useState<string>('');
  const [outputHasil, setOutputHasil] = useState<string>('');
  const [volume, setVolume] = useState<string>('1');
  const [satuan, setSatuan] = useState<string>('Dokumen');
  const [keterangan, setKeterangan] = useState<string>('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string>('');

  const speechSupported = useMemo(() => isSpeechRecognitionSupported(), []);
  const recorderSupported = useMemo(() => isMediaRecorderSupported(), []);
  const [voiceMode, setVoiceMode] = useState<'speech' | 'audio'>(() =>
    isSpeechRecognitionSupported() ? 'speech' : 'audio'
  );
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isProcessingVoice, setIsProcessingVoice] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [lastRawTranscript, setLastRawTranscript] = useState<string>('');
  const [voiceNotice, setVoiceNotice] = useState<{
    tone: 'success' | 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechFinalRef = useRef<string>('');
  const speechInterimRef = useRef<string>('');
  const cancelRecordingFlagRef = useRef<boolean>(false);
  const timerRef = useRef<number | null>(null);

  const monthlyEntries = useMemo(() => {
    return entries
      .filter((e) => e.tanggal.startsWith(selectedMonthKey))
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
        return a.createdAt.localeCompare(b.createdAt);
      });
  }, [entries, selectedMonthKey]);

  const monthLabel = formatMonthlyTabName(selectedMonthKey);
  const isProfileIncomplete = !profile.nama.trim() || !profile.nip.trim();

  const pendingUpsertIds = useMemo(() => {
    return new Set(
      pendingQueue.filter((q) => q.action === 'upsert').map((q) => q.entryId)
    );
  }, [pendingQueue]);

  const monthPendingCount = useMemo(() => {
    return pendingQueue.filter((q) => q.monthKey === selectedMonthKey).length;
  }, [pendingQueue, selectedMonthKey]);

  const lastQueueError = useMemo(() => {
    return pendingQueue.find((q) => Boolean(q.lastError))?.lastError ?? '';
  }, [pendingQueue]);

  const renderItemSyncStatus = (item: LckhEntry) => {
    const isPending =
      pendingUpsertIds.has(item.id) ||
      item.syncStatus === 'pending' ||
      item.syncStatus === 'error';

    if (isPending) {
      return (
        <span
          title={item.syncError || 'Menunggu sinkronisasi ke Google Sheets'}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700"
        >
          {!isOnline ? (
            <CloudOff className="h-3 w-3 shrink-0" />
          ) : (
            <Clock className="h-3 w-3 shrink-0" />
          )}
          <span>Menunggu Sinkronisasi (Offline)</span>
        </span>
      );
    }

    if (item.syncStatus === 'synced') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0D7A5F]">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span>Tersinkron</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
        <span>Tersimpan Lokal</span>
      </span>
    );
  };

  const nextAutoNumber = useMemo(() => {
    const targetMonth = getMonthKeyFromDate(tanggal);
    const countInTargetMonth = entries.filter((e) => e.tanggal.startsWith(targetMonth)).length;
    return editingId ? null : countInTargetMonth + 1;
  }, [entries, tanggal, editingId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUraian = uraian.trim();
    const cleanOutput = outputHasil.trim();
    const numVolume = Number(volume);
    const cleanSatuan = satuan.trim();

    if (!tanggal) {
      setFormError('Pilih tanggal kegiatan terlebih dahulu.');
      return;
    }
    if (!cleanUraian) {
      setFormError('Uraian kegiatan/tugas wajib diisi.');
      return;
    }
    if (!cleanOutput) {
      setFormError('Output / hasil kerja wajib diisi.');
      return;
    }
    if (isNaN(numVolume) || numVolume <= 0) {
      setFormError('Volume harus lebih dari 0.');
      return;
    }
    if (!cleanSatuan) {
      setFormError('Satuan wajib diisi.');
      return;
    }

    setFormError('');
    onSaveEntry(
      {
        tanggal,
        uraian: cleanUraian,
        output: cleanOutput,
        volume: numVolume,
        satuan: cleanSatuan,
        keterangan: keterangan.trim(),
      },
      editingId ?? undefined
    );

    const entryMonth = getMonthKeyFromDate(tanggal);
    if (entryMonth !== selectedMonthKey) {
      onChangeMonth(entryMonth);
    }

    setUraian('');
    setOutputHasil('');
    setVolume('1');
    setKeterangan('');
    setEditingId(null);
    setLiveTranscript('');
    setLastRawTranscript('');
    setVoiceNotice(null);
  };

  const handleStartEdit = (entry: LckhEntry) => {
    setEditingId(entry.id);
    setTanggal(entry.tanggal);
    setUraian(entry.uraian);
    setOutputHasil(entry.output ?? '');
    setVolume(String(entry.volume));
    setSatuan(entry.satuan);
    setKeterangan(entry.keterangan ?? '');
    setFormError('');
    setLiveTranscript('');
    setLastRawTranscript('');
    setVoiceNotice(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setTanggal(getTodayISO());
    setUraian('');
    setOutputHasil('');
    setVolume('1');
    setSatuan('Dokumen');
    setKeterangan('');
    setFormError('');
    setLiveTranscript('');
    setLastRawTranscript('');
    setVoiceNotice(null);
  };

  const adjustVolume = (delta: number) => {
    const curr = Number(volume) || 0;
    const next = Math.max(1, Math.round((curr + delta) * 100) / 100);
    setVolume(String(next));
  };

  const clearRecordingTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopMediaTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearRecordingTimer();
      cancelRecordingFlagRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore cleanup error
      }
      stopMediaTracks();
    };
  }, []);

  const applyVoiceProcessingResult = async (payload: {
    transcript?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    const rawFallback = (payload.transcript || '').trim();
    if (rawFallback) {
      setUraian(rawFallback);
      setLastRawTranscript(rawFallback);
    }

    setIsProcessingVoice(true);
    setVoiceNotice({
      tone: 'info',
      text: payload.audioBase64
        ? 'Mentranskripsi rekaman audio dan merapikannya menjadi kalimat laporan yang lugas & terukur...'
        : 'Merapikan catatan menjadi kalimat laporan yang jelas, lugas, dan terukur...',
    });

    const result = await formatVoiceWithGemini({
      transcript: rawFallback || undefined,
      audioBase64: payload.audioBase64,
      mimeType: payload.mimeType,
      profile,
    });

    setIsProcessingVoice(false);

    if (result.rawTranscript) {
      setLastRawTranscript(result.rawTranscript);
    }

    if (result.status === 'formatted' && result.uraian && result.output) {
      setUraian(result.uraian);
      setOutputHasil(result.output);
      if (typeof result.volume === 'number' && result.volume > 0) {
        setVolume(String(result.volume));
      }
      if (result.satuan && result.satuan.trim()) {
        setSatuan(result.satuan.trim());
      }
      setFormError('');
      setVoiceNotice({
        tone: 'success',
        text: result.message,
      });
      return;
    }

    if (result.status === 'offline' || result.status === 'raw_fallback') {
      if (result.rawTranscript) {
        setUraian(result.rawTranscript);
      }
      setVoiceNotice({
        tone: 'warning',
        text: result.message,
      });
      return;
    }

    setVoiceNotice({
      tone: 'error',
      text: result.message,
    });
  };

  const startRecordingTimer = () => {
    clearRecordingTimer();
    setRecordingSeconds(0);
    timerRef.current = window.setInterval(() => {
      setRecordingSeconds((prev) => {
        const next = prev + 1;
        if (next >= 120) {
          // Batas aman 2 menit agar ukuran audio tetap ringan
          window.setTimeout(() => {
            handleStopVoiceRecording();
          }, 0);
        }
        return next;
      });
    }, 1000);
  };

  const startSpeechDictation = () => {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      if (recorderSupported) {
        setVoiceMode('audio');
        void startAudioRecording();
      } else {
        setVoiceNotice({
          tone: 'error',
          text: 'Browser ini belum mendukung dikte suara maupun perekaman audio.',
        });
      }
      return;
    }

    cancelRecordingFlagRef.current = false;
    speechFinalRef.current = '';
    speechInterimRef.current = '';
    setLiveTranscript('');
    setFormError('');
    setVoiceNotice(null);

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = 'id-ID';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsRecording(true);
        startRecordingTimer();
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalized = speechFinalRef.current;
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalized = `${finalized} ${piece}`.trim();
          } else {
            interim = `${interim} ${piece}`.trim();
          }
        }
        speechFinalRef.current = finalized;
        speechInterimRef.current = interim;
        setLiveTranscript([finalized, interim].filter(Boolean).join(' ').trim());
      };

      recognition.onerror = (event) => {
        clearRecordingTimer();
        setIsRecording(false);
        recognitionRef.current = null;

        if (cancelRecordingFlagRef.current) return;

        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          setVoiceNotice({
            tone: 'error',
            text: 'Izin mikrofon ditolak. Aktifkan akses mikrofon pada browser/HP Android untuk menggunakan input suara.',
          });
          return;
        }

        if (
          (event.error === 'network' ||
            event.error === 'service-not-allowed' ||
            event.error === 'language-not-supported') &&
          recorderSupported
        ) {
          setVoiceMode('audio');
          setVoiceNotice({
            tone: 'warning',
            text: 'Dikte langsung browser tidak tersedia di perangkat/jaringan ini. Dialihkan ke mode Rekam Audio.',
          });
          return;
        }

        if (event.error === 'no-speech') {
          const captured = [speechFinalRef.current, speechInterimRef.current]
            .filter(Boolean)
            .join(' ')
            .trim();
          if (!captured) {
            setVoiceNotice({
              tone: 'warning',
              text: 'Tidak ada suara yang terdeteksi. Coba dekatkan mikrofon dan mulai ulang.',
            });
          }
          return;
        }

        setVoiceNotice({
          tone: 'error',
          text: `Dikte suara terhenti (${event.error}). Anda dapat beralih ke mode Rekam Audio atau mengetik manual.`,
        });
      };

      recognition.onend = () => {
        clearRecordingTimer();
        setIsRecording(false);
        recognitionRef.current = null;

        if (cancelRecordingFlagRef.current) {
          setLiveTranscript('');
          return;
        }

        const capturedText = [speechFinalRef.current, speechInterimRef.current]
          .filter(Boolean)
          .join(' ')
          .trim();
        setLiveTranscript('');

        if (capturedText) {
          void applyVoiceProcessingResult({ transcript: capturedText });
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      clearRecordingTimer();
      setIsRecording(false);
      recognitionRef.current = null;
      if (recorderSupported) {
        setVoiceMode('audio');
        setVoiceNotice({
          tone: 'warning',
          text: 'Dikte langsung gagal dimulai. Silakan tekan tombol rekam pada mode Rekam Audio.',
        });
      }
    }
  };

  const startAudioRecording = async () => {
    if (!recorderSupported) {
      setVoiceNotice({
        tone: 'error',
        text: 'Perekaman audio MediaRecorder tidak didukung pada browser ini.',
      });
      return;
    }

    cancelRecordingFlagRef.current = false;
    setFormError('');
    setVoiceNotice(null);
    setLiveTranscript('');
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        clearRecordingTimer();
        setIsRecording(false);
        stopMediaTracks();
        mediaRecorderRef.current = null;
        setVoiceNotice({
          tone: 'error',
          text: 'Terjadi gangguan saat merekam audio dari mikrofon.',
        });
      };

      recorder.onstop = async () => {
        clearRecordingTimer();
        setIsRecording(false);
        stopMediaTracks();
        mediaRecorderRef.current = null;

        if (cancelRecordingFlagRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: finalMime });
        audioChunksRef.current = [];

        if (audioBlob.size < 600) {
          setVoiceNotice({
            tone: 'warning',
            text: 'Rekaman terlalu singkat atau kosong. Silakan rekam ulang sambil berbicara.',
          });
          return;
        }

        try {
          const base64 = await blobToBase64(audioBlob);
          await applyVoiceProcessingResult({
            audioBase64: base64,
            mimeType: finalMime,
          });
        } catch {
          setVoiceNotice({
            tone: 'error',
            text: 'Gagal membaca file audio hasil rekaman.',
          });
        }
      };

      recorder.start(250);
      setIsRecording(true);
      startRecordingTimer();
    } catch {
      clearRecordingTimer();
      setIsRecording(false);
      stopMediaTracks();
      setVoiceNotice({
        tone: 'error',
        text: 'Mikrofon tidak dapat diakses. Pastikan izin mikrofon diizinkan pada perangkat Anda.',
      });
    }
  };

  const handleStartVoiceRecording = () => {
    if (isRecording || isProcessingVoice) return;
    if (voiceMode === 'speech' && speechSupported) {
      startSpeechDictation();
    } else {
      void startAudioRecording();
    }
  };

  const handleStopVoiceRecording = () => {
    clearRecordingTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        setIsRecording(false);
      }
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        setIsRecording(false);
        stopMediaTracks();
      }
    }
  };

  const handleCancelVoiceRecording = () => {
    cancelRecordingFlagRef.current = true;
    clearRecordingTimer();
    setIsRecording(false);
    setLiveTranscript('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    stopMediaTracks();
  };

  const handlePolishExistingUraian = () => {
    const clean = uraian.trim();
    if (!clean || isRecording || isProcessingVoice) return;
    void applyVoiceProcessingResult({ transcript: clean });
  };

  const formatDuration = (secs: number): string => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-5">
      {/* Identity Bar at Top */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {isProfileIncomplete ? (
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">
                Identitas Pegawai belum lengkap
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                Lengkapi Nama, NIP, Jabatan, Pangkat/Gol, dan Pejabat Penilai sekali saja agar tersimpan otomatis.
              </p>
            </div>
          ) : (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{profile.nama}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                <span className="font-mono tabular-nums">NIP {profile.nip}</span>
                {profile.pangkatGol && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{profile.pangkatGol}</span>
                  </>
                )}
                {profile.jabatan && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{profile.jabatan}</span>
                  </>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onGoToProfile}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <UserCog className="h-4 w-4 text-[#0F2942]" />
            <span>{isProfileIncomplete ? 'Isi Profil Pegawai' : 'Ubah Profil & Sheets'}</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Form Input Harian */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? 'Ubah Kegiatan Harian' : 'Input Kegiatan Harian'}
            </h2>
            {nextAutoNumber !== null ? (
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-500">
                No. Urut #{nextAutoNumber}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
              >
                Batal Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700" htmlFor="input-tanggal">
                Tanggal Kegiatan
              </label>
              <input
                id="input-tanggal"
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-[#0F2942] focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">{formatTanggalIndonesia(tanggal)}</p>
            </div>

            {/* Voice Dictation / Audio Recorder for SKP */}
            {(speechSupported || recorderSupported) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AudioLines className="h-4 w-4 shrink-0 text-[#0F2942]" />
                    <span className="text-xs font-bold text-slate-900">
                      Input Suara Kegiatan
                    </span>
                  </div>

                  {speechSupported && recorderSupported && !isRecording && !isProcessingVoice && (
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setVoiceMode('speech')}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          voiceMode === 'speech'
                            ? 'bg-[#0F2942] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Dikte Langsung
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceMode('audio')}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          voiceMode === 'audio'
                            ? 'bg-[#0F2942] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Rekam Audio
                      </button>
                    </div>
                  )}
                </div>

                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                  {voiceMode === 'speech'
                    ? 'Ucapkan pekerjaan dan jumlah hasilnya (misal "menyusun 2 laporan bulanan"). Sistem merapikan ke Uraian, Output, serta Volume/Satuan agar siap diedit.'
                    : 'Rekam suara pekerjaan dan jumlah hasilnya, lalu sistem mentranskripsi serta mengisi Uraian, Output, dan Volume/Satuan secara terukur.'}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {!isRecording ? (
                    <>
                      <button
                        type="button"
                        onClick={handleStartVoiceRecording}
                        disabled={isProcessingVoice}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163A5F] disabled:opacity-60 transition"
                      >
                        {isProcessingVoice ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                            <span>Menyusun Laporan Terukur...</span>
                          </>
                        ) : (
                          <>
                            <Mic className="h-4 w-4 shrink-0" />
                            <span>
                              {voiceMode === 'speech' ? 'Mulai Dikte Suara' : 'Rekam Catatan Suara'}
                            </span>
                          </>
                        )}
                      </button>

                      {uraian.trim().length > 0 && !isProcessingVoice && (
                        <button
                          type="button"
                          onClick={handlePolishExistingUraian}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition whitespace-nowrap"
                          title="Rapikan isi Uraian Kegiatan saat ini menjadi bahasa baku yang lugas & terukur beserta Output dan Satuan"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#0D7A5F]" />
                          <span>Rapikan Bahasa</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleStopVoiceRecording}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 transition"
                      >
                        <Square className="h-3.5 w-3.5 fill-current shrink-0" />
                        <span>
                          Selesai & Proses ({formatDuration(recordingSeconds)})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelVoiceRecording}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                        aria-label="Batalkan rekaman"
                      >
                        <X className="h-4 w-4" />
                        <span>Batal</span>
                      </button>
                    </>
                  )}
                </div>

                {isRecording && (
                  <div className="mt-2.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-red-700">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-red-600 animate-pulse" />
                        {voiceMode === 'speech' ? 'Mendengarkan (id-ID)...' : 'Merekam audio...'}
                      </span>
                      <span className="font-mono tabular-nums">{formatDuration(recordingSeconds)}</span>
                    </div>
                    {liveTranscript && (
                      <p className="mt-1 text-xs italic leading-relaxed text-slate-700">
                        &ldquo;{liveTranscript}&rdquo;
                      </p>
                    )}
                  </div>
                )}

                {voiceNotice && !isRecording && (
                  <div
                    className={`mt-2.5 rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                      voiceNotice.tone === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : voiceNotice.tone === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : voiceNotice.tone === 'error'
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <p>{voiceNotice.text}</p>
                    {lastRawTranscript && voiceNotice.tone === 'success' && (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 pt-1.5 text-[11px] text-emerald-900/80">
                        <span className="line-clamp-2">
                          <span className="font-semibold">Transkripsi asli:</span> {lastRawTranscript}
                        </span>
                        <button
                          type="button"
                          onClick={() => setUraian(lastRawTranscript)}
                          className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline hover:text-emerald-950 shrink-0"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Pakai Teks Mentah</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700" htmlFor="input-uraian">
                Uraian Kegiatan / Tugas
              </label>
              <textarea
                id="input-uraian"
                rows={3}
                value={uraian}
                onChange={(e) => setUraian(e.target.value)}
                placeholder="Tuliskan kegiatan atau tugas yang dilaksanakan hari ini secara ringkas dan jelas..."
                required
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700" htmlFor="input-output">
                Output / Hasil Kerja
              </label>
              <input
                id="input-output"
                type="text"
                value={outputHasil}
                onChange={(e) => setOutputHasil(e.target.value)}
                placeholder="Contoh: Tersusunnya dokumen laporan bulanan..."
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="input-volume">
                  Volume
                </label>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => adjustVolume(-1)}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 active:scale-95 transition"
                    aria-label="Kurangi volume"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    id="input-volume"
                    type="number"
                    step="any"
                    min="0.01"
                    value={volume}
                    onChange={(e) => setVolume(e.target.value)}
                    required
                    className="h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-2 text-center font-mono text-sm font-semibold tabular-nums text-slate-900 focus:border-[#0F2942] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => adjustVolume(1)}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 active:scale-95 transition"
                    aria-label="Tambah volume"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700" htmlFor="input-satuan">
                  Satuan
                </label>
                <input
                  id="input-satuan"
                  type="text"
                  value={satuan}
                  onChange={(e) => setSatuan(e.target.value)}
                  placeholder="Dokumen / Kegiatan"
                  required
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-500">Pilih cepat satuan:</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {SATUAN_PRESETS.map((preset) => {
                  const active = satuan.trim().toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSatuan(preset)}
                      className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0F2942] text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700" htmlFor="input-keterangan">
                Keterangan (Opsional)
              </label>
              <input
                id="input-keterangan"
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Opsional: catatan pendukung atau keterangan tambahan"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F2942] focus:outline-none"
              />
            </div>

            {formError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A5F] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0A624C] active:scale-[0.99] transition"
            >
              <Save className="h-4 w-4 shrink-0" />
              <span>{editingId ? 'Simpan Perubahan' : 'Simpan Kegiatan Harian'}</span>
            </button>

            <p className="text-[11px] leading-relaxed text-slate-500">
              Catatan: Tanda Tangan Elektronik (TTE) tidak diunggah pada form ini dan diproses secara otomatis di aplikasi resmi kantor saat laporan diunggah dan diperiksa.
            </p>
          </form>
        </section>

        {/* Right: Monthly Ledger & Google Sheets Sync */}
        <section className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            {/* Month Switcher + Summary */}
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Daftar Kegiatan · {monthLabel}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {monthlyEntries.length} catatan tersimpan · Nomor urut otomatis
                </p>
              </div>

              <div className="flex items-center gap-1 self-start rounded-xl border border-slate-200 bg-slate-50 p-1 sm:self-auto">
                <button
                  type="button"
                  onClick={() => onChangeMonth(shiftMonthKey(selectedMonthKey, -1))}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-white transition-colors"
                  aria-label="Bulan sebelumnya"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="min-w-[120px] px-2 text-center text-xs font-bold text-slate-900">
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

            {/* Google Sheets Monthly Sync Strip */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-slate-800">
                      Google Sheets · Tab <span className="font-mono">{monthLabel}</span>
                    </p>
                    {isFlushingQueue ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F2942]">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Menyinkronkan antrean...</span>
                      </span>
                    ) : pendingQueue.length === 0 && sheetsConfig.lastSyncedAt ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0D7A5F]">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Tersinkron</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-600">
                    {sheetsConfig.spreadsheetId
                      ? `File: ${sheetsConfig.spreadsheetName}`
                      : 'Belum terhubung ke file Spreadsheet'}
                  </p>
                </div>

                {!hasToken ? (
                  <GoogleSignInButton
                    onClick={onSignIn}
                    loading={isLoggingIn}
                    label={
                      pendingQueue.length > 0
                        ? `Hubungkan Google (${pendingQueue.length} Antrean)`
                        : 'Hubungkan Google'
                    }
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={onManualSyncQueue}
                        disabled={isFlushingQueue || isSyncingSheets}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isFlushingQueue ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {isFlushingQueue
                            ? 'Menyinkronkan...'
                            : `Sinkronkan Ulang (${pendingQueue.length})`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onRequestLoadMonth}
                      disabled={isSyncingSheets || isFlushingQueue || !isOnline}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      <span>Muat Tab</span>
                    </button>
                    <button
                      type="button"
                      onClick={onRequestSyncMonth}
                      disabled={isSyncingSheets || isFlushingQueue || !isOnline}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#163A5F] transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      <span>{isSyncingSheets ? 'Menyinkronkan...' : 'Sinkronkan ke Sheets'}</span>
                    </button>
                  </div>
                )}
              </div>

              {pendingQueue.length > 0 && (
                <div className="mt-3 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2">
                    {!isOnline ? (
                      <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    ) : (
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    )}
                    <div className="leading-relaxed">
                      <p className="font-semibold">
                        {pendingQueue.length} perubahan menunggu sinkronisasi
                        {monthPendingCount > 0 && monthPendingCount !== pendingQueue.length
                          ? ` (${monthPendingCount} pada ${monthLabel})`
                          : ''}
                      </p>
                      <p className="text-[11px] text-amber-800">
                        {!isOnline
                          ? 'Perangkat offline. Antrean tersimpan aman di perangkat dan disinkronkan otomatis saat online kembali.'
                          : !hasToken
                            ? 'Hubungkan akun Google di atas agar antrean otomatis tersinkron ke Google Sheets.'
                            : lastQueueError
                              ? `Kendala terakhir: ${lastQueueError}. Tekan Sinkronkan Ulang untuk mencoba lagi.`
                              : 'Siap disinkronkan ke Google Sheets secara otomatis tanpa duplikasi.'}
                      </p>
                    </div>
                  </div>
                  {!hasToken && isOnline && (
                    <button
                      type="button"
                      onClick={onManualSyncQueue}
                      disabled={isFlushingQueue}
                      className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Cek Sinkron</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Activity List */}
            {monthlyEntries.length === 0 ? (
              <div className="py-10 text-center">
                <FileText className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700">
                  Belum ada kegiatan pada {monthLabel}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Isi form di sebelah {typeof window !== 'undefined' && window.innerWidth >= 1024 ? 'kiri' : 'atas'} untuk menambahkan capaian kinerja harian Anda.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Stacked List */}
                <div className="mt-4 divide-y divide-slate-100 md:hidden">
                  {monthlyEntries.map((item, idx) => (
                    <div key={item.id} className="py-3.5 first:pt-1 last:pb-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-bold tabular-nums text-[#0F2942]">
                              #{idx + 1}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatTanggalSingkat(item.tanggal)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {item.volume} {item.satuan}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
                            {item.uraian}
                          </p>
                          {item.output?.trim() && (
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              <span className="font-semibold text-slate-700">Output:</span>{' '}
                              {item.output}
                            </p>
                          )}
                          {item.keterangan?.trim() && (
                            <p className="mt-1 text-xs leading-relaxed text-slate-500">
                              <span className="font-semibold text-slate-600">Keterangan:</span>{' '}
                              {item.keterangan}
                            </p>
                          )}
                          <div className="mt-1.5">{renderItemSyncStatus(item)}</div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(item)}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            aria-label={`Ubah kegiatan ${idx + 1}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteEntry(item)}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Hapus kegiatan ${idx + 1}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Clean Data Table */}
                <div className="mt-4 hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                        <th className="w-10 py-2.5 pr-2">No.</th>
                        <th className="w-28 py-2.5 pr-3">Tanggal</th>
                        <th className="py-2.5 pr-3">Uraian Kegiatan / Tugas</th>
                        <th className="py-2.5 pr-3">Output / Hasil Kerja</th>
                        <th className="w-24 py-2.5 pr-3 text-right">Volume</th>
                        <th className="w-32 py-2.5 pr-3">Keterangan</th>
                        <th className="w-36 py-2.5 pr-3">Status</th>
                        <th className="w-20 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlyEntries.map((item, idx) => (
                        <tr key={item.id} className="align-top hover:bg-slate-50/70">
                          <td className="py-3 pr-2 font-mono text-xs font-bold tabular-nums text-[#0F2942]">
                            {idx + 1}
                          </td>
                          <td className="py-3 pr-3 text-xs text-slate-600 whitespace-nowrap">
                            {formatTanggalSingkat(item.tanggal)}
                          </td>
                          <td className="py-3 pr-3 text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
                            {item.uraian}
                          </td>
                          <td className="py-3 pr-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                            {item.output?.trim() || '-'}
                          </td>
                          <td className="py-3 pr-3 text-right text-xs font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                            {item.volume} {item.satuan}
                          </td>
                          <td className="py-3 pr-3 text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
                            {item.keterangan?.trim() || '-'}
                          </td>
                          <td className="py-3 pr-3">
                            {renderItemSyncStatus(item)}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(item)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                              aria-label={`Ubah kegiatan ${idx + 1}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteEntry(item)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label={`Hapus kegiatan ${idx + 1}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Primary CTA: Lihat Rekap & Cetak */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onGoToRekap}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-5 py-3 text-sm font-semibold text-white hover:bg-[#163A5F] transition-colors"
              >
                <Printer className="h-4 w-4 shrink-0" />
                <span>Lihat Rekap & Cetak</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
