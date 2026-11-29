"use client";

// Helper: fetch dengan timeout paksa via AbortController.
// Mencegah request hang selamanya saat koneksi "setengah mati".
async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}


import { useState, useEffect, useRef, useCallback, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock, ShieldAlert, ChevronLeft, ChevronRight, CheckCircle2, AlertTriangle, Send, Grid3X3, Maximize2, X } from "lucide-react";
import toast from "react-hot-toast";
import SoalText from "@/components/soal-text";
import QuestionRenderer from "@/components/ujian/QuestionRenderer";

export type SimulationExamData = {
  sesiId: string;
  sisaWaktuDetik: number;
  durasiMenit: number;
  soal: any[];
};

const EXAM_FONT_STEPS = [0.85, 0.92, 1, 1.15, 1.3, 1.5] as const;
const DEFAULT_EXAM_FONT_IDX = 2; // 100%

export default function ClientMengerjakanUjian({
  simulationData,
  simulationLabel,
}: {
  simulationData?: SimulationExamData;
  simulationLabel?: string;
} = {}) {
  const isSimulation = Boolean(simulationData);
  const router = useRouter();
  const searchParams = useSearchParams();
  const sesiId = simulationData?.sesiId ?? searchParams?.get("s");

  const [examFontIdx, setExamFontIdx] = useState<number>(DEFAULT_EXAM_FONT_IDX);
  const examFontScale = EXAM_FONT_STEPS[examFontIdx];

  useEffect(() => {
    try {
      const saved = localStorage.getItem("exam_font_scale_idx");
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed < EXAM_FONT_STEPS.length) {
          setExamFontIdx(parsed);
        }
      }
    } catch {
      /* abaikan bila localStorage tidak tersedia */
    }
  }, []);

  const updateExamFontIdx = useCallback((nextIdx: number) => {
    const clamped = Math.max(0, Math.min(EXAM_FONT_STEPS.length - 1, nextIdx));
    setExamFontIdx(clamped);
    try {
      localStorage.setItem("exam_font_scale_idx", String(clamped));
    } catch {
      /* abaikan */
    }
  }, []);

  const [examData, setExamData] = useState<any>(simulationData ?? null);
  const examDataRef = useRef<any>(simulationData ?? null); // Ref utk avoid stale closure di handleAnswerSubmit
  const setExamDataSynced = useCallback((data: any) => {
    examDataRef.current = data;
    setExamData(data);
  }, []);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number>(simulationData?.sisaWaktuDetik ?? 0);
  const [hasStarted, setHasStarted] = useState(isSimulation);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [secureMode, setSecureMode] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<CSSProperties | undefined>(undefined);
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);

  // Anti-cheat refs
  const hasSubmitted = useRef(false);
  const timeLeftRef = useRef<number>(0);

  // Mirror timeLeft ke ref agar polling bisa baca nilai terbaru tanpa stale closure
  useEffect(() => { timeLeftRef.current = timeLeft; }, [timeLeft]);

  const wakeLockRef = useRef<any>(null);
  const baselineHeightRef = useRef<number>(0);
  const showSummaryRef = useRef(false);

  useEffect(() => {
    if (isSimulation) return;
    if (!sesiId) return router.replace("/santri/ujian");

    const initializeData = async () => {
      // 1. Coba ambil dari localStorage
      const stored = localStorage.getItem(`exam_${sesiId}`);

      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.sisaWaktuDetik === undefined && !parsed.predictedEndTime) {
          localStorage.removeItem(`exam_${sesiId}`);
          localStorage.removeItem(`exam_versions_${sesiId}`);
          localStorage.removeItem(`exam_queue_${sesiId}`);
        } else {
          let remaining = 0;
          if (parsed.predictedEndTime) {
            remaining = Math.max(0, Math.floor((parsed.predictedEndTime - Date.now()) / 1000));
          } else {
            parsed.predictedEndTime = Date.now() + (parsed.sisaWaktuDetik * 1000);
            localStorage.setItem(`exam_${sesiId}`, JSON.stringify(parsed));
            remaining = parsed.sisaWaktuDetik;
          }

          const storedVers = localStorage.getItem(`exam_versions_${sesiId}`);
          if (storedVers) {
            try {
              const parsedVers = JSON.parse(storedVers);
              currentVersions.current = new Map(Object.entries(parsedVers.current || {}));
              savedVersions.current = new Map(Object.entries(parsedVers.saved || {}));
            } catch(e) {}
          }

          // Restore antrean kirim yang belum selesai (selamat dari refresh)
          const storedQueue = localStorage.getItem(`exam_queue_${sesiId}`);
          if (storedQueue) {
            try {
              const arr = JSON.parse(storedQueue);
              if (Array.isArray(arr)) pendingQueue.current = new Map(arr);
            } catch(e) {}
          }

          // Hitung jawaban belum tersimpan agar peringatan tampil benar setelah refresh
          {
            let failed = 0;
            currentVersions.current.forEach((curVer, soalId) => {
              const savedVer = savedVersions.current.get(soalId) || 0;
              if (savedVer < curVer) failed++;
            });
            setFailedSaveCount(failed);
            setUnsavedCount(pendingQueue.current.size);
          }

          setExamDataSynced(parsed);
          setTimeLeft(remaining);
          return;
        }
      }

      // 2. Jika tidak ada di localStorage, jangan langsung tendang. 
      // Minta user ke halaman utama untuk klik "Meneruskan Ujian" (ini otomatis me-restore data dari server)
      toast.error("Sesi lokal terhapus. Anda akan dialihkan untuk memuat ulang data ujian dari server.");
      router.replace("/santri/ujian");
    };

    initializeData();
  }, [sesiId, router]);

  // Grace period 2.5s before strict anti-cheat activates 
  // (to prevent 'blur'/'resize' triggering immediately on fullscreen animation)
  useEffect(() => {
    if (isSimulation) return;
    if (hasStarted) {
      const timer = setTimeout(() => setSecureMode(true), 2500);
      return () => clearTimeout(timer);
    }
  }, [hasStarted, isSimulation]);

  // Sync ref so async anti-cheat callbacks can check current summary state
  useEffect(() => {
    showSummaryRef.current = showSummary;
  }, [showSummary]);

  // Wake Lock API to prevent screen from sleeping during the exam
  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator && !hasSubmitted.current) {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      }
    } catch (err: any) {
      console.warn(`Wake Lock request failed: ${err.message}`);
    }
  };

  useEffect(() => {
    if (hasStarted && !hasSubmitted.current) {
      requestWakeLock();

      // Re-request if visibility changes back to visible (though our anti-cheat usually handles tab switches)
      const handleVisChange = () => {
        if (document.visibilityState === 'visible') {
          requestWakeLock();
        }
      };

      document.addEventListener("visibilitychange", handleVisChange);

      return () => {
        document.removeEventListener("visibilitychange", handleVisChange);
        if (wakeLockRef.current) {
          wakeLockRef.current.release().catch(() => { });
          wakeLockRef.current = null;
        }
      };
    }
  }, [hasStarted]);

  // Kunci pinch-to-zoom dua jari di iOS Safari (iOS 10+ mengabaikan user-scalable=no untuk pinch).
  // Berlaku sama persis di ujian usbu'i santri maupun halaman /simulasi-ujian.
  useEffect(() => {
    if (!hasStarted || hasSubmitted.current) return;

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    const preventMultiTouchZoom = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };

    document.addEventListener("gesturestart", preventGesture, { passive: false });
    document.addEventListener("gesturechange", preventGesture, { passive: false });
    document.addEventListener("gestureend", preventGesture, { passive: false });
    document.addEventListener("touchmove", preventMultiTouchZoom, { passive: false });

    return () => {
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
      document.removeEventListener("gestureend", preventGesture);
      document.removeEventListener("touchmove", preventMultiTouchZoom);
    };
  }, [hasStarted]);

  // Handle Fullscreen & Anti-Cheat
  useEffect(() => {
    if (!secureMode || hasSubmitted.current) return;

    // ── Platform Detection ──
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

    // 1. Block Keyboard Shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) {
        e.preventDefault();
      }
      if (['F5', 'F11', 'F12'].includes(e.key)) {
        e.preventDefault();
      }
    };

    // 1b. Defense in depth; answer fields use the page keyboard and stay readonly.
    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
    };
    // Catch IME-injected paste (Samsung Keyboard "Papan Klip", Gboard clipboard)
    // IME events vary by OS; this legacy filter is not evidence of cheating.
    // The page keyboard updates answer state directly instead of relying on these events.
    const handleBeforeInput = (e: InputEvent) => {
      if (
        e.inputType === 'insertFromPaste' ||
        e.inputType === 'insertFromDrop' ||
        e.inputType === 'insertReplacementText' ||
        (e.inputType === 'insertText' && e.data && e.data.length > 2)
      ) {
        e.preventDefault();
      }
    };

    // 2. Disable Context Menu
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    // 3. Tab Visibility Change & Auto Submit
    //    iOS: grace 5s (swipe gesture / notifikasi sekilas bisa trigger hidden)
    //    Android: grace 5s (cukup untuk notifikasi sekilas, tapi tidak cukup untuk buka WA/ChatGPT)
    const VISIBILITY_GRACE = isIOS ? 5000 : 5000;
    let visibilityTimer: ReturnType<typeof setTimeout> | null = null;
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // Tab kembali visible — batalkan pending submit
        if (visibilityTimer) { clearTimeout(visibilityTimer); visibilityTimer = null; }
        return;
      }
      if (hasSubmitted.current) return;

      visibilityTimer = setTimeout(() => {
        if (document.hidden && !hasSubmitted.current && !showSummaryRef.current) {
          handleAutoSubmit("TAB_CLOSE");
        }
      }, VISIBILITY_GRACE);
    };

    // 4. Before Unload confirmation
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasSubmitted.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    // 5. Blur Detection — catches floating/overlay apps
    //    iOS: grace 8s (Safari toolbar collapse/expand sering trigger blur)
    //    Android: grace 5s
    let blurTimer: ReturnType<typeof setTimeout> | null = null;
    const BLUR_GRACE = isIOS ? 8000 : 5000;

    const isVirtualKeyboardOpen = () => {
      if (window.visualViewport) {
        return window.innerHeight - window.visualViewport.height > 150;
      }
      return false;
    };

    // Grace period setelah keyboard ditutup — beberapa HP (Samsung A55, Oppo A16)
    // mengembalikan document.hasFocus() = false sesaat setelah keyboard hilang,
    // yang memicu blur/focus_lost auto-submit secara false positive.
    const keyboardDismissGraceRef = { active: false, timer: null as ReturnType<typeof setTimeout> | null };
    let wasKeyboardOpen = false;

    const handleVisualViewportChange = () => {
      const kbOpen = isVirtualKeyboardOpen();

      // Keyboard baru saja DITUTUP (dulu terbuka, sekarang tertutup)
      if (wasKeyboardOpen && !kbOpen) {
        keyboardDismissGraceRef.active = true;
        if (keyboardDismissGraceRef.timer) clearTimeout(keyboardDismissGraceRef.timer);
        keyboardDismissGraceRef.timer = setTimeout(() => {
          keyboardDismissGraceRef.active = false;
        }, 3000); // 3 detik grace period setelah keyboard hilang
      }

      wasKeyboardOpen = kbOpen;

      // Keyboard-Aware Auto-Scroll (lewati jika memakai ExamKeyboard halaman agar tidak bentrok di iOS Safari)
      const active = document.activeElement as HTMLElement;
      if (
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') &&
        active.dataset.examInput !== 'true'
      ) {
        setTimeout(() => {
          active.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 150);
      }
    };

    const handleBlur = () => {
      if (hasSubmitted.current) return;
      if (isVirtualKeyboardOpen()) return;
      if (keyboardDismissGraceRef.active) return; // Skip saat grace period keyboard

      blurTimer = setTimeout(() => {
        if (!document.hasFocus() && !hasSubmitted.current && !showSummaryRef.current && !isVirtualKeyboardOpen() && !keyboardDismissGraceRef.active) {
          handleAutoSubmit("FLOATING_APP");
        }
      }, BLUR_GRACE);
    };

    const handleFocus = () => {
      if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
    };

    // 6. Periodic Focus Check — DIHAPUS 2026-10-15
    //    Alasan: interval jalan tiap 5 detik di jadwal tetap TANPA grace period,
    //    sehingga submit bisa terjadi 1-3 detik setelah santri pergi
    //    (tergantung posisi tick interval), bahkan saat santri sudah kembali
    //    dalam grace period. Blur timer (5 detik) sudah cukup menangani
    //    kasus kehilangan fokus. Satu pemicu = satu timer = tidak ada race condition.

    // 7. Split-Screen Detection (Android only)
    //    Bandingkan innerHeight saat ini vs baseline saat mulai ujian
    //    Jika menyusut >35% tanpa keyboard → split-screen terdeteksi
    //    PENTING: Skip saat orientasi berubah (auto-rotate)
    const orientationGraceRef = { active: false };

    const handleOrientationChange = () => {
      // Saat rotasi layar, update baseline dan beri grace period 1.5s
      orientationGraceRef.active = true;
      setTimeout(() => {
        baselineHeightRef.current = window.innerHeight;
        orientationGraceRef.active = false;
      }, 1500);
    };

    const handleResize = () => {
      if (hasSubmitted.current || isIOS || showSummaryRef.current) return;
      if (orientationGraceRef.active) return; // Skip saat rotasi

      const baseline = baselineHeightRef.current;
      if (!baseline) return;

      const currentHeight = window.innerHeight;
      const shrinkRatio = currentHeight / baseline;

      // Cek apakah ini rotasi (luas layar relatif sama) atau split-screen (luas menyusut)
      const currentArea = window.innerWidth * window.innerHeight;
      const baselineArea = (window.screen?.width || window.innerWidth) * (window.screen?.height || window.innerHeight);
      const areaShrink = baselineArea > 0 ? currentArea / baselineArea : 1;

      // Split-screen: height menyusut >35% DAN luas layar juga menyusut >30%
      if (shrinkRatio < 0.65 && areaShrink < 0.7 && !isVirtualKeyboardOpen()) {
        handleAutoSubmit("SPLIT_SCREEN");
      }
    };

    // Listen untuk orientation change event
    window.addEventListener("orientationchange", handleOrientationChange);

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("paste", handlePaste as any, true);
    document.addEventListener("drop", handleDrop as any, true);
    document.addEventListener("beforeinput", handleBeforeInput as any, true);
    window.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("resize", handleResize);
    window.visualViewport?.addEventListener("resize", handleVisualViewportChange);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("paste", handlePaste as any, true);
      document.removeEventListener("drop", handleDrop as any, true);
      document.removeEventListener("beforeinput", handleBeforeInput as any, true);
      window.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleOrientationChange);
      window.visualViewport?.removeEventListener("resize", handleVisualViewportChange);
      if (blurTimer) clearTimeout(blurTimer);
      if (visibilityTimer) clearTimeout(visibilityTimer);
    };
  }, [secureMode, sesiId]);

  // Timer countdown effect — hanya menghitung mundur, tidak trigger auto-submit
  useEffect(() => {
    if (!hasStarted || hasSubmitted.current || timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [hasStarted, timeLeft]);

  // Auto-submit saat waktu habis — terpisah dari timer agar tidak terjebak closure basi
  useEffect(() => {
    if (isSimulation) return;
    if (hasStarted && timeLeft <= 0 && !hasSubmitted.current && examData) {
      handleAutoSubmit("TIME_UP");
    }
  }, [timeLeft, hasStarted, examData, isSimulation]);

  // Polling Real-Time (15 detik):
  // 1. Deteksi tutup paksa oleh admin → halaman langsung dialihkan ke hasil
  // 2. Sinkronisasi tambahan waktu dari pengawas → timer HP otomatis bertambah
  // 3. Pengaman waktu habis versi server → auto-submit walau timer HP belum nol
  useEffect(() => {
    if (isSimulation) return;
    if (!hasStarted || hasSubmitted.current || !sesiId) return;

    const pullStatus = async () => {
      try {
        const currentFailed = updateFailedCount();
        const res = await fetch(`/api/santri/ujian/status?sesiId=${sesiId}&unsaved=${currentFailed}`);
        if (!res.ok) return;
        const data = await res.json();
        if (hasSubmitted.current) return;

        // 1. Tutup paksa oleh admin
        if (data.status && data.status !== "MENGERJAKAN") {
          hasSubmitted.current = true;
          // Keluar fullscreen
          if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => { });
          }
          toast.error("Ujian telah diakhiri oleh Pengawas/Admin.");
          router.replace(`/santri/ujian/hasil?s=${sesiId}`);
          return;
        }

        // 2 & 3. Sinkronisasi waktu dari server
        if (typeof data.sisaWaktuDetik === "number") {
          const serverSisa = data.sisaWaktuDetik;
          // Pengaman: server bilang waktu habis → paksa timer HP ke 0,
          // efek auto-submit yang sudah ada akan menangani sisanya
          if (serverSisa <= 0) {
            timeLeftRef.current = 0;
            setTimeLeft(0);
            return;
          }
          // Tambahan waktu dari pengawas: server > HP (toleransi 60 detik drift)
          const clientSisa = timeLeftRef.current;
          if (serverSisa > clientSisa + 60) {
            const added = Math.round((serverSisa - clientSisa) / 60);
            timeLeftRef.current = serverSisa;
            setTimeLeft(serverSisa);
            try {
              const stored = localStorage.getItem(`exam_${sesiId}`);
              if (stored) {
                const parsed = JSON.parse(stored);
                parsed.predictedEndTime = Date.now() + serverSisa * 1000;
                parsed.sisaWaktuDetik = serverSisa;
                localStorage.setItem(`exam_${sesiId}`, JSON.stringify(parsed));
              }
            } catch {}
            toast.success(`Pengawas menambahkan ${added} menit.`);
          }
        }
      } catch (err) {
        // Abaikan error jaringan saat polling
      }
    };

    const interval = setInterval(pullStatus, 15000);
    return () => clearInterval(interval);
  }, [hasStarted, sesiId, router]);

  // Sinkronkan container ujian dengan ukuran visualViewport aktual.
  // Mengatasi footer/navigasi terpotong saat transisi fullscreen Android Chrome (bug 100dvh),
  // maupun saat browser HP terlanjur ter-zoom / mode Situs Desktop.
  useEffect(() => {
    if (!hasStarted || typeof window === "undefined") {
      setViewportStyle(undefined);
      return;
    }

    const timers: ReturnType<typeof setTimeout>[] = [];

    const syncViewport = () => {
      const vv = window.visualViewport;
      const innerW = window.innerWidth;
      const innerH = window.innerHeight;

      if (!vv || vv.width < 100 || vv.height < 100) {
        setViewportWidth(innerW);
        setViewportStyle(undefined);
        return;
      }

      const isZoomedOrOffset =
        Math.abs(vv.scale - 1) > 0.02 ||
        Math.abs(vv.offsetTop) > 0.5 ||
        Math.abs(vv.offsetLeft) > 0.5 ||
        Math.abs(vv.width - innerW) > 1.5;

      const visibleW = Math.round(isZoomedOrOffset ? vv.width : Math.min(vv.width, innerW));
      const visibleH = Math.round(isZoomedOrOffset ? vv.height : Math.min(vv.height, innerH));

      setViewportWidth(visibleW);

      if (isZoomedOrOffset) {
        setViewportStyle({
          top: `${vv.offsetTop}px`,
          left: `${vv.offsetLeft}px`,
          right: "auto",
          bottom: "auto",
          width: `${visibleW}px`,
          height: `${visibleH}px`,
        });
      } else {
        setViewportStyle({
          top: 0,
          left: 0,
          right: 0,
          bottom: "auto",
          height: `${visibleH}px`,
        });
      }
    };

    const syncViewportSettled = () => {
      syncViewport();
      timers.push(setTimeout(syncViewport, 150));
      timers.push(setTimeout(syncViewport, 450));
    };

    // Track Fullscreen status for fallback UI + reflow setelah animasi fullscreen
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
      baselineHeightRef.current = window.innerHeight;
      syncViewportSettled();
    };

    syncViewportSettled();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewportSettled);
    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => {
      timers.forEach((t) => clearTimeout(t));
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewportSettled);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [hasStarted]);

  const enterFullscreen = () => {
    const elem = document.documentElement;
    if (elem.requestFullscreen) {
      elem.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
        toast.error("Browser Anda menolak fullscreen. Harap izinkan popup/fullscreen.");
      });
    }
  };

  const handleMulai = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    baselineHeightRef.current = window.innerHeight;
    enterFullscreen();
    setHasStarted(true);
  };

  // ===== ROBUST SAVE SYSTEM (v2 — anti hang & anti deadlock) =====
  // Perbaikan dari bug jawaban hilang / tidak terkirim:
  // 1. fetchWithTimeout: SEMUA request dibatalkan paksa setelah 15 detik (AbortController).
  //    fetch tanpa timeout bisa hang selamanya saat sinyal "setengah mati".
  // 2. processQueue: while-loop dengan finally — flag isProcessing SELALU di-reset.
  //    Menggantikan pola rekursif + safety timer yang bisa deadlock & race.
  // 3. pendingQueue dipersist ke localStorage — selamat dari refresh.
  // 4. Sync 45 detik: rebuild antrean dari selisih versi lalu proses.
  //    Dijalankan juga 3 detik setelah halaman dimuat (tidak menunggu 45 detik).
  const isProcessing = useRef(false);
  const keyboardSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingQueue = useRef<Map<string, { payload: any; version: number }>>(new Map());
  const savedVersions = useRef<Map<string, number>>(new Map());
  const currentVersions = useRef<Map<string, number>>(new Map());
  const [unsavedCount, setUnsavedCount] = useState(0);
  const [failedSaveCount, setFailedSaveCount] = useState(0);

  const persistVersions = useCallback(() => {
    try {
      localStorage.setItem(`exam_versions_${sesiId}`, JSON.stringify({
        current: Object.fromEntries(currentVersions.current),
        saved: Object.fromEntries(savedVersions.current)
      }));
    } catch (e) {}
  }, [sesiId]);

  const persistQueue = useCallback(() => {
    try {
      localStorage.setItem(`exam_queue_${sesiId}`, JSON.stringify([...pendingQueue.current.entries()]));
    } catch (e) {}
  }, [sesiId]);

  const updateFailedCount = useCallback(() => {
    let failed = 0;
    currentVersions.current.forEach((curVer, soalId) => {
      const savedVer = savedVersions.current.get(soalId) || 0;
      if (savedVer < curVer) failed++;
    });
    setFailedSaveCount(failed);
    return failed;
  }, []);

  // Kirim SATU jawaban dengan timeout paksa. Return true jika tersimpan di DB.
  const sendAnswer = useCallback(async (soalId: string, payload: any, version: number): Promise<boolean> => {
    try {
      const res = await fetchWithTimeout("/api/santri/ujian/jawab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sesiId, soalId, ...payload })
      }, 15000);
      if (res.ok) {
        const curVer = currentVersions.current.get(soalId) || 0;
        if (version >= curVer) {
          savedVersions.current.set(soalId, version);
          persistVersions();
        }
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }, [sesiId, persistVersions]);

  // Proses antrean sampai habis. Flag SELALU di-reset via finally — anti deadlock.
  const processQueue = useCallback(async () => {
    if (isProcessing.current) return;
    isProcessing.current = true;
    try {
      while (pendingQueue.current.size > 0) {
        if (hasSubmitted.current) break;
        const entry = pendingQueue.current.entries().next().value as [string, { payload: any; version: number }] | undefined;
        if (!entry) break;
        const [soalId, item] = entry;
        pendingQueue.current.delete(soalId);
        setUnsavedCount(pendingQueue.current.size);
        persistQueue();
        await sendAnswer(soalId, item.payload, item.version);
      }
    } finally {
      isProcessing.current = false;
      setUnsavedCount(pendingQueue.current.size);
      persistQueue();
      updateFailedCount();
    }
  }, [sendAnswer, persistQueue, updateFailedCount]);

  useEffect(() => () => { if (keyboardSaveTimer.current) clearTimeout(keyboardSaveTimer.current); }, []);

  // Bangun ulang antrean dari selisih versi (dipakai periodic sync & setelah refresh)
  const rebuildQueueFromVersions = useCallback(() => {
    try {
      const stored = localStorage.getItem(`exam_${sesiId}`);
      if (!stored) return;
      const parsed = JSON.parse(stored);
      if (!parsed.soal) return;
      let added = 0;
      for (const s of parsed.soal) {
        // A cleared text answer is also an edit that must reach the server.
        const savedVer = savedVersions.current.get(s.soalId) || 0;
        const curVer = currentVersions.current.get(s.soalId) || 0;
        if (savedVer < curVer && !pendingQueue.current.has(s.soalId)) {
          const p: any = {};
          if (s.opsiTerpilih) p.opsiId = s.opsiTerpilih;
          if (typeof s.jawabanTeks === "string") p.jawabanTeks = s.jawabanTeks;
          if (s.jawabanData && Object.keys(s.jawabanData).length > 0) p.jawabanData = s.jawabanData;
          if (s.rpiId) p.rpiId = s.rpiId;
          pendingQueue.current.set(s.soalId, { payload: p, version: curVer });
          added++;
        }
      }
      if (added > 0) {
        setUnsavedCount(pendingQueue.current.size);
        persistQueue();
      }
    } catch (e) {}
  }, [sesiId, persistQueue]);

  // Periodic sync setiap 45 detik + sekali 3 detik setelah mount (untuk kasus refresh)
  useEffect(() => {
    if (isSimulation) return;
    if (!hasStarted || hasSubmitted.current || !sesiId) return;

    const doSync = async () => {
      if (hasSubmitted.current) return;
      rebuildQueueFromVersions();
      await processQueue();
    };

    const initialTimer = setTimeout(doSync, 3000);
    const syncInterval = setInterval(doSync, 45000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(syncInterval);
    };
  }, [hasStarted, sesiId, rebuildQueueFromVersions, processQueue]);

  // Flush sebelum submit: kirim SEMUA jawaban yang belum ter-confirm di DB
  const flushUnsavedAnswers = async () => {
    // Tunggu antrean yang sedang diproses selesai (maks 15 detik)
    const start = Date.now();
    while (isProcessing.current && Date.now() - start < 15000) {
      await new Promise(r => setTimeout(r, 200));
    }

    const stored = localStorage.getItem(`exam_${sesiId}`);
    if (!stored) return;

    try {
      const parsed = JSON.parse(stored);
      if (!parsed.soal) return;

      // Kirim SEMUA jawaban yang sudah diisi dan versinya belum cocok
      const unsaved = parsed.soal.filter((s: any) => {
        // Compare versions even when the last edit cleared the answer.
        const savedVer = savedVersions.current.get(s.soalId) || 0;
        const curVer = currentVersions.current.get(s.soalId) || 0;
        return savedVer < curVer;
      });

      if (unsaved.length === 0) return;

      // Kirim secara serial dengan retry
      for (const s of unsaved) {
        const p: any = {};
        if (s.opsiTerpilih) p.opsiId = s.opsiTerpilih;
        if (typeof s.jawabanTeks === "string") p.jawabanTeks = s.jawabanTeks;
        if (s.jawabanData && Object.keys(s.jawabanData).length > 0) p.jawabanData = s.jawabanData;
        if (s.rpiId) p.rpiId = s.rpiId;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fetchWithTimeout("/api/santri/ujian/jawab", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sesiId, soalId: s.soalId, ...p })
            }, 15000);
            if (res.ok) break; // Berhasil, lanjut ke soal berikutnya
          } catch (e) {
            if (attempt === 0) await new Promise(r => setTimeout(r, 500)); // Tunggu 500ms sebelum retry
          }
        }
      }
    } catch (e) {
      console.error("[FLUSH] Error:", e);
    }
  };

  const handleAutoSubmit = async (reason: string) => {
    if (hasSubmitted.current) return;
    hasSubmitted.current = true;
    setIsSubmitting(true);

    // PENTING: Flush semua jawaban ke DB sebelum submit
    await flushUnsavedAnswers();

    // Hapus local storage
    if (sesiId) {
      localStorage.removeItem(`exam_${sesiId}`);
      localStorage.removeItem(`exam_versions_${sesiId}`);
      localStorage.removeItem(`exam_queue_${sesiId}`);
    }

    // Keluar fullscreen
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => { });
    }

    try {
      const res = await fetch("/api/santri/ujian/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sesiId, reason })
      });
      if (res.ok) {
        toast.error("Ujian otomatis di-submit karena alasan keamanan / waktu habis.");
        router.replace(`/santri/ujian/hasil?s=${sesiId}`);
      }
    } catch {
      router.replace("/santri/ujian");
    }
  };

  const handleManualSubmit = async () => {
    if (isSimulation) {
      toast.success("Mode simulasi: pengujian selesai (tidak menyimpan ke database).");
      setShowSummary(false);
      return;
    }
    if (hasSubmitted.current) return;
    hasSubmitted.current = true;
    setIsSubmitting(true);

    // PENTING: Flush semua jawaban ke DB sebelum submit
    await flushUnsavedAnswers();

    if (sesiId) {
      localStorage.removeItem(`exam_${sesiId}`);
      localStorage.removeItem(`exam_versions_${sesiId}`);
      localStorage.removeItem(`exam_queue_${sesiId}`);
    }

    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => { });
    }

    try {
      const res = await fetch("/api/santri/ujian/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sesiId, reason: "MANUAL" })
      });
      if (res.ok) {
        toast.success("Berhasil mensubmit ujian Anda.");
        router.replace(`/santri/ujian/hasil?s=${sesiId}`);
      } else {
        throw new Error("Failed");
      }
    } catch (err) {
      toast.error("Gagal submit. Server tidak merespon.");
      router.replace("/santri/ujian");
    }
  };

  const handleAnswerSubmit = useCallback((soalId: string, payload: { opsiId?: string, jawabanTeks?: string, jawabanData?: any }) => {
    if (hasSubmitted.current) return;
    // Gunakan REF — bukan state — agar selalu dapat data terbaru (hindari stale closure)
    const latestExamData = examDataRef.current;
    if (!latestExamData) return;

    // Naikkan versi jawaban untuk soal ini
    const newVersion = (currentVersions.current.get(soalId) || 0) + 1;
    currentVersions.current.set(soalId, newVersion);

    // Optimistic UI + localStorage (selalu berhasil, deep copy soal array)
    const newSoalArr = latestExamData.soal.map((s: any) => s.soalId === soalId ? { ...s } : s);
    const curSoal = newSoalArr.find((s: any) => s.soalId === soalId);
    if (!curSoal) return;

    if (payload.opsiId !== undefined) curSoal.opsiTerpilih = payload.opsiId;
    if (payload.jawabanTeks !== undefined) curSoal.jawabanTeks = payload.jawabanTeks;
    if (payload.jawabanData !== undefined) curSoal.jawabanData = payload.jawabanData;

    const newExamData = { ...latestExamData, soal: newSoalArr };
    setExamDataSynced(newExamData);
    if (isSimulation) {
      savedVersions.current.set(soalId, newVersion);
      return;
    }

    localStorage.setItem(`exam_${sesiId}`, JSON.stringify(newExamData));
    persistVersions();

    // Masukkan ke antrean (persist) lalu proses — anti deadlock, anti hang
    pendingQueue.current.set(soalId, { payload, version: newVersion });
    setUnsavedCount(pendingQueue.current.size);
    persistQueue();
    // Persist every key locally immediately; coalesce network writes while typing.
    if (keyboardSaveTimer.current) clearTimeout(keyboardSaveTimer.current);
    keyboardSaveTimer.current = setTimeout(() => { keyboardSaveTimer.current = null; void processQueue(); }, 400);
  }, [isSimulation, sesiId, persistVersions, persistQueue, processQueue]);

  const toggleRagu = useCallback(() => {
    if (hasSubmitted.current) return;
    const latestExamData = examDataRef.current;
    if (!latestExamData) return;
    const curSoal = latestExamData.soal[currentIdx];
    if (!curSoal) return;
    const newRagu = (curSoal.rpiId === "RAGU") ? null : "RAGU";

    // Deep copy soal array untuk React re-render yang benar
    const newSoalArr = latestExamData.soal.map((s: any, i: number) => i === currentIdx ? { ...s, rpiId: newRagu } : s);
    const newExamData = { ...latestExamData, soal: newSoalArr };
    setExamDataSynced(newExamData);
    if (isSimulation) return;
    localStorage.setItem(`exam_${sesiId}`, JSON.stringify(newExamData));

    // Naikkan versi dan kirim melalui robust save
    const newVersion = (currentVersions.current.get(curSoal.soalId) || 0) + 1;
    currentVersions.current.set(curSoal.soalId, newVersion);
    persistVersions();

    const payload: any = { rpiId: newRagu };
    if (curSoal.opsiTerpilih) payload.opsiId = curSoal.opsiTerpilih;
    if (typeof curSoal.jawabanTeks === "string") payload.jawabanTeks = curSoal.jawabanTeks;
    if (curSoal.jawabanData && Object.keys(curSoal.jawabanData).length > 0) payload.jawabanData = curSoal.jawabanData;

    pendingQueue.current.set(curSoal.soalId, { payload, version: newVersion });
    setUnsavedCount(pendingQueue.current.size);
    persistQueue();
    processQueue();
  }, [isSimulation, currentIdx, sesiId, persistVersions, persistQueue, processQueue]);

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  if (!examData) return <div className="min-h-screen flex items-center justify-center bg-gray-100">Memuat Sesi...</div>;

  if (!hasStarted) {
    return (
      <div className="min-h-screen bg-white md:bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-lg w-full p-8 shadow-sm md:shadow-lg text-center border-t-8 border-t-blue-600">
          <div className="mx-auto w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mb-6">
            <AlertTriangle size={32} />
          </div>
          <h1 className="text-2xl font-bold font-display text-gray-800 mb-2">Siap Memulai Ujian?</h1>
          <p className="text-gray-500 mb-6 px-4">
            Saat tombol ditekan, browser akan masuk mode <strong>Fullscreen</strong>. Jangan berpindah tab atau menutup jendela ujian.
          </p>
          {/iPad|iPhone|iPod/.test(typeof navigator !== 'undefined' ? navigator.userAgent : '') && (
            <div className="bg-blue-50 text-blue-800 border border-blue-100 rounded-xl p-4 text-sm text-left mb-4 shadow-inner">
              <strong>📱 Pengguna iPhone:</strong> Fullscreen tidak didukung di Safari/Chrome iOS. Pastikan Anda tidak membuka notifikasi, Control Center, atau berpindah aplikasi selama ujian berlangsung.
            </div>
          )}
          <div className="bg-orange-50 text-orange-800 border border-orange-100 rounded-xl p-4 text-sm text-left mb-8 shadow-inner">
            <strong>PERINGATAN:</strong> Segala bentuk perpindahan jendela, notifikasi yang menggeser fokus browser, membuka layar belah dua (split-screen), atau keluar dari Fullscreen akan otomatis menyelesaikan (Submit) ujian Anda.
          </div>
          <button
            onClick={handleMulai}
            className="w-full bg-blue-600 text-white font-bold py-4 rounded-xl text-lg hover:bg-blue-700 transition shadow-md shadow-blue-200"
          >
            SAYA SIAP, MULAI UJIAN
          </button>
        </div>
      </div>
    );
  }

  // EXAM UI (FULLSCREEN)
  if (!examData || !examData.soal || examData.soal.length === 0) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col justify-center items-center">
        <h2 className="text-xl font-bold mb-4">Memuat Data Ujian...</h2>
        <p className="text-gray-500 text-sm">Jika tidak memuat, silakan muat ulang halaman atau login kembali.</p>
      </div>
    );
  }

  // Failsafe jika currentIdx di luar batas (misal dari cache lama saat mapel ditambah admin)
  const soal = examData.soal[currentIdx];
  const sameTypeSoals = examData.soal.filter((s: any) => (s.mapelId || '') === (soal.mapelId || '') && s.tipeSoal === soal.tipeSoal);
  const currentTypeIdx = sameTypeSoals.findIndex((s: any) => s.soalId === soal.soalId) + 1;
  const currentTypeTotal = sameTypeSoals.length;
  const readableType = (soal.tipeSoal || "Soal").replace(/_/g, ' ');

  const isAnswered = (s: any) => !!s.opsiTerpilih || !!s.jawabanTeks || (s.jawabanData && Object.keys(s.jawabanData).length > 0);
  const answeredCount = examData.soal.filter(isAnswered).length;
  const isLastQuestion = currentIdx === examData.soal.length - 1;

  const raguList = examData.soal.filter((s: any) => s.rpiId === "RAGU");
  const unansweredList = examData.soal.filter((s: any) => !isAnswered(s));
  const unsavedList = examData.soal.filter((s: any) => {
    const Answered = isAnswered(s);
    const curVer = currentVersions.current.get(s.soalId) || 0;
    const savedVer = savedVersions.current.get(s.soalId) || 0;
    return Answered && (savedVer < curVer);
  });
  const canSubmit = raguList.length === 0 && unansweredList.length === 0 && unsavedList.length === 0;
  // Tampilkan sidebar desktop hanya bila lebar visual >= 1024px.
  // Mencegah HP (landscape 800-930px, DPI kecil, atau mode Situs Desktop 980px) kehilangan tombol navigasi Grid3X3.
  const isCompactLayout = viewportWidth !== null ? viewportWidth < 1024 : null;

  if (showSummary) {
    return (
      <div
        className="fixed inset-0 touch-manipulation bg-gray-50 flex flex-col font-sans z-50 overflow-hidden"
        style={viewportStyle}
      >
        <style dangerouslySetInnerHTML={{
          __html: `
          aside { display: none !important; }
          .app-footer { display: none !important; }
          .santri-bottom-nav, nav.fixed.bottom-0 { display: none !important; }
          .santri-mobile-menu-btn { display: none !important; }
          html, body { overflow: hidden !important; overscroll-behavior: none; touch-action: manipulation; }
        `}} />
        <div
          className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 flex items-start justify-center"
          style={{
            paddingTop: "max(1rem, env(safe-area-inset-top))",
            paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
          }}
        >
          <div className="my-auto bg-white rounded-3xl max-w-2xl w-full p-6 md:p-8 shadow-xl">
            <h1 className="text-xl md:text-2xl font-bold font-display text-gray-800 mb-6 pb-4 border-b">Ringkasan Ujian</h1>

            <div className="grid grid-cols-3 gap-3 mb-6">
              <div className="bg-green-50 p-3 md:p-4 rounded-2xl text-center border border-green-100">
                <div className="text-2xl md:text-3xl font-black text-green-700 mb-1">{answeredCount - raguList.filter(isAnswered).length}</div>
                <div className="text-[10px] md:text-xs font-bold text-green-600 uppercase tracking-wider">Terjawab</div>
              </div>
              <div className="bg-orange-50 p-3 md:p-4 rounded-2xl text-center border border-orange-100">
                <div className="text-2xl md:text-3xl font-black text-orange-600 mb-1">{raguList.length}</div>
                <div className="text-[10px] md:text-xs font-bold text-orange-500 uppercase tracking-wider">Ragu-Ragu</div>
              </div>
              <div className="bg-gray-50 p-3 md:p-4 rounded-2xl text-center border border-gray-200">
                <div className="text-2xl md:text-3xl font-black text-gray-700 mb-1">{unansweredList.length}</div>
                <div className="text-[10px] md:text-xs font-bold text-gray-500 uppercase tracking-wider">Belum Dijawab</div>
              </div>
            </div>

            {/* Daftar soal bermasalah */}
            {(raguList.length > 0 || unansweredList.length > 0 || unsavedList.length > 0) && (
              <div className="mb-6 space-y-4">
                {unsavedList.length > 0 && (
                  <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
                    <h3 className="text-sm font-bold text-yellow-800 mb-2 flex items-center gap-2">
                      <AlertTriangle size={16} /> Jawaban Belum Tersimpan ({unsavedList.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {unsavedList.map((s: any) => {
                        const idx = examData.soal.findIndex((x: any) => x.soalId === s.soalId);
                        return (
                          <button
                            key={s.soalId}
                            onClick={() => { setCurrentIdx(idx); setShowSummary(false); }}
                            className="w-10 h-10 rounded-lg bg-yellow-400 text-yellow-900 font-bold text-sm flex items-center justify-center hover:bg-yellow-500 border border-yellow-500 transition-all shadow-sm active:scale-95"
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {raguList.length > 0 && (
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                    <h3 className="text-sm font-bold text-orange-700 mb-2 flex items-center gap-2">
                      <AlertTriangle size={16} /> Soal Ragu-Ragu ({raguList.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {raguList.map((s: any) => {
                        const idx = examData.soal.findIndex((x: any) => x.soalId === s.soalId);
                        return (
                          <button
                            key={s.soalId}
                            onClick={() => { setCurrentIdx(idx); setShowSummary(false); }}
                            className="w-10 h-10 rounded-lg bg-orange-400 text-white font-bold text-sm flex items-center justify-center hover:bg-orange-500 transition-all shadow-sm active:scale-95"
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {unansweredList.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                    <h3 className="text-sm font-bold text-red-700 mb-2 flex items-center gap-2">
                      <ShieldAlert size={16} /> Soal Belum Dijawab ({unansweredList.length})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {unansweredList.map((s: any) => {
                        const idx = examData.soal.findIndex((x: any) => x.soalId === s.soalId);
                        return (
                          <button
                            key={s.soalId}
                            onClick={() => { setCurrentIdx(idx); setShowSummary(false); }}
                            className="w-10 h-10 rounded-lg bg-red-400 text-white font-bold text-sm flex items-center justify-center hover:bg-red-500 transition-all shadow-sm active:scale-95"
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <p className="text-xs text-center text-gray-500 font-medium">
                  Klik nomor soal di atas untuk menuju soal tersebut.
                </p>
              </div>
            )}

            {!canSubmit && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 text-center">
                <p className="text-sm font-bold text-red-800">
                  ⚠️ Anda belum bisa mengumpulkan jawaban.
                </p>
                <p className="text-xs text-red-700 mt-1">
                  Pastikan semua soal sudah dijawab, tidak ada yang ditandai ragu-ragu, dan semua jawaban sudah tersimpan.
                </p>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setShowSummary(false)} className="flex-1 py-3 md:py-3.5 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition text-sm">
                Kembali ke Soal
              </button>
              <button
                onClick={handleManualSubmit}
                disabled={isSubmitting || !canSubmit}
                className={`flex-1 py-3 md:py-3.5 font-bold rounded-xl shadow-md transition flex justify-center items-center gap-2 text-sm ${canSubmit
                    ? 'bg-green-600 text-white hover:bg-green-700 shadow-green-200'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed shadow-none'
                  }`}
              >
                {isSubmitting ? "Mengirim..." : <><Send size={16} /> Kumpulkan Jawaban</>}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 touch-manipulation bg-gray-50 flex ${isCompactLayout === false ? "flex-row" : isCompactLayout === null ? "flex-col lg:flex-row" : "flex-col"} font-sans selection:bg-blue-100 overflow-hidden z-50`}
      style={viewportStyle}
    >

      {/* Hide Global Navigasi Saat CBT + kunci overflow & cegah double-tap zoom iOS */}
      {hasStarted && !hasSubmitted.current && !showSummary && (
        <style dangerouslySetInnerHTML={{
          __html: `
          aside { display: none !important; }
          .app-footer { display: none !important; }
          .santri-bottom-nav, nav.fixed.bottom-0 { display: none !important; }
          .santri-mobile-menu-btn { display: none !important; }
          html, body { overflow: hidden !important; overscroll-behavior: none; touch-action: manipulation; }
          .exam-font-scaled[data-scaled="true"] .text-sm:not([data-exam-input="true"]) { font-size: calc(0.875rem * var(--exam-font-scale, 1)) !important; }
          .exam-font-scaled[data-scaled="true"] .text-base:not([data-exam-input="true"]) { font-size: calc(1rem * var(--exam-font-scale, 1)) !important; }
          .exam-font-scaled[data-scaled="true"] .text-lg:not([data-exam-input="true"]) { font-size: calc(1.125rem * var(--exam-font-scale, 1)) !important; }
          .exam-font-scaled[data-scaled="true"] .text-xl:not([data-exam-input="true"]) { font-size: calc(1.25rem * var(--exam-font-scale, 1)) !important; }
          .exam-font-scaled[data-scaled="true"] .text-2xl:not([data-exam-input="true"]) { font-size: calc(1.5rem * var(--exam-font-scale, 1)) !important; }
          .exam-font-scaled[data-scaled="true"] .text-3xl:not([data-exam-input="true"]) { font-size: calc(1.875rem * var(--exam-font-scale, 1)) !important; }
          @media (min-width: 640px) {
            .exam-font-scaled[data-scaled="true"] .sm\\:text-lg { font-size: calc(1.125rem * var(--exam-font-scale, 1)) !important; }
            .exam-font-scaled[data-scaled="true"] .sm\\:text-xl { font-size: calc(1.25rem * var(--exam-font-scale, 1)) !important; }
            .exam-font-scaled[data-scaled="true"] .sm\\:text-2xl { font-size: calc(1.5rem * var(--exam-font-scale, 1)) !important; }
          }
          @media (min-width: 768px) {
            .exam-font-scaled[data-scaled="true"] .md\\:text-base { font-size: calc(1rem * var(--exam-font-scale, 1)) !important; }
            .exam-font-scaled[data-scaled="true"] .md\\:text-lg { font-size: calc(1.125rem * var(--exam-font-scale, 1)) !important; }
            .exam-font-scaled[data-scaled="true"] .md\\:text-xl { font-size: calc(1.25rem * var(--exam-font-scale, 1)) !important; }
            .exam-font-scaled[data-scaled="true"] .md\\:text-2xl { font-size: calc(1.5rem * var(--exam-font-scale, 1)) !important; }
            .exam-font-scaled[data-scaled="true"] .md\\:text-3xl { font-size: calc(1.875rem * var(--exam-font-scale, 1)) !important; }
          }
        `}} />
      )}

      {/* LEFT: Soal Area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col h-full overflow-hidden px-0 bg-white">

        {/* Banner Simulasi (hanya tampil di /simulasi-ujian) */}
        {isSimulation && (
          <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-[11px] font-bold text-amber-800 flex items-center justify-between gap-2 shrink-0">
            <span className="truncate">🧪 {simulationLabel || "Mode Simulasi Ujian (Tanpa Token & Tidak Tersimpan)"}</span>
            <span className="shrink-0 text-[10px] font-semibold bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full">
              {examData.soal.length} Soal
            </span>
          </div>
        )}

        {/* Header 2 Baris Responsif: Baris 1 (Mapel + Timer), Baris 2 (Jenis Soal utuh + Kontrol Font + Navigasi) */}
        <div className="bg-white border-b shadow-sm z-10 shrink-0">
          {/* Baris 1: Nomor Soal, Nama Mapel (besar & jelas), Timer */}
          <div
            className="px-3 sm:px-4 md:px-6 pt-2.5 pb-2 md:py-3 flex justify-between items-center gap-2.5"
            style={isCompactLayout === false ? undefined : {
              paddingTop: "max(0.625rem, env(safe-area-inset-top))",
              paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
              paddingRight: "max(0.75rem, env(safe-area-inset-right))",
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div className="w-9 h-9 md:w-10 md:h-10 shrink-0 bg-[var(--color-primary)] text-white font-extrabold text-base md:text-lg rounded-xl flex items-center justify-center shadow-sm tabular-nums">
                {currentTypeIdx}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className="text-sm sm:text-base md:text-lg font-extrabold text-blue-700 leading-tight line-clamp-2"
                  title={soal.namaMapel || "Mata Pelajaran"}
                >
                  {soal.namaMapel || "Mata Pelajaran"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {unsavedCount > 0 && (
                <div
                  className="flex shrink-0 items-center justify-center gap-1 px-2 py-1 bg-orange-100 text-orange-700 rounded-lg text-[11px] font-bold tabular-nums animate-pulse"
                  title={`${unsavedCount} jawaban sedang disimpan...`}
                >
                  ⏳ {unsavedCount > 99 ? "99+" : unsavedCount}
                </div>
              )}
              <div className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 bg-gradient-to-r rounded-xl shadow-inner font-mono font-bold text-sm sm:text-lg transition-colors tabular-nums ${timeLeft < 300 ? 'from-red-600 to-rose-500 text-white shadow-red-200 animate-pulse' : 'from-gray-100 to-gray-50 text-gray-800 border'}`}>
                <Clock size={15} className="sm:w-4 sm:h-4 shrink-0" />
                {formatTime(timeLeft)}
              </div>
            </div>
          </div>

          {/* Baris 2: Jenis Soal Utuh + Kontrol Font (lebar tetap, tidak pernah menggeser) + Navigasi */}
          <div
            className="bg-gray-50/90 border-t border-gray-100 px-3 sm:px-4 md:px-6 py-1.5 flex items-center justify-between gap-2"
            style={isCompactLayout === false ? undefined : {
              paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
              paddingRight: "max(0.75rem, env(safe-area-inset-right))",
            }}
          >
            <div className="min-w-0 flex-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
              <h1
                className="font-bold text-xs sm:text-sm text-gray-800 uppercase tracking-wide leading-snug break-words"
                title={`${readableType} ${currentTypeIdx} / ${currentTypeTotal}`}
              >
                {readableType}
              </h1>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-100/80 text-blue-800 text-[11px] sm:text-xs font-extrabold tabular-nums shrink-0">
                {currentTypeIdx} / {currentTypeTotal}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {/* Kontrol Ukuran Huruf (A- | 100% | A+) — lebar persentase fixed agar nol geser */}
              <div className="flex items-center bg-white rounded-lg border border-gray-200 shadow-2xs overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => updateExamFontIdx(examFontIdx - 1)}
                  disabled={examFontIdx === 0}
                  className="w-8 h-7 sm:h-8 flex items-center justify-center text-xs font-extrabold text-gray-700 hover:bg-gray-100 active:bg-blue-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  aria-label="Perkecil ukuran font"
                  title="Perkecil ukuran font"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => updateExamFontIdx(DEFAULT_EXAM_FONT_IDX)}
                  className={`w-[38px] h-7 sm:h-8 flex items-center justify-center text-[10px] font-bold hover:bg-gray-100 transition border-x border-gray-200 tabular-nums cursor-pointer ${examFontIdx === DEFAULT_EXAM_FONT_IDX ? "text-gray-500" : "text-blue-700 bg-blue-50/70"}`}
                  aria-label="Reset ukuran font ke 100%"
                  title="Klik untuk reset ukuran font ke 100%"
                >
                  {Math.round(examFontScale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => updateExamFontIdx(examFontIdx + 1)}
                  disabled={examFontIdx === EXAM_FONT_STEPS.length - 1}
                  className="w-8 h-7 sm:h-8 flex items-center justify-center text-xs font-extrabold text-gray-700 hover:bg-gray-100 active:bg-blue-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                  aria-label="Perbesar ukuran font"
                  title="Perbesar ukuran font"
                >
                  A+
                </button>
              </div>

              {/* Fullscreen Fallback Toggle */}
              {!isFullscreen && hasStarted && !hasSubmitted.current && (
                <button
                  onClick={enterFullscreen}
                  className="w-8 h-7 sm:h-8 flex items-center justify-center rounded-lg bg-orange-100 text-orange-600 hover:bg-orange-200 transition shrink-0"
                  aria-label="Kembali ke fullscreen"
                  title="Kembali ke fullscreen"
                >
                  <Maximize2 size={15} />
                </button>
              )}

              {/* Mobile / Compact Nav Toggle */}
              {isCompactLayout !== false && (
                <button
                  onClick={() => setShowMobileNav(!showMobileNav)}
                  className={`${isCompactLayout === null ? "lg:hidden " : ""}h-7 sm:h-8 px-2 flex items-center justify-center gap-1 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 transition shrink-0 text-xs font-bold`}
                  aria-label="Navigasi Soal"
                  title="Navigasi Soal"
                >
                  <Grid3X3 size={15} />
                  <span className="hidden xs:inline sm:inline">Soal</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile / Compact Navigator Overlay */}
        {showMobileNav && isCompactLayout !== false && (
          <div
            className={`${isCompactLayout === null ? "lg:hidden " : ""}fixed inset-0 z-50 bg-black/50 backdrop-blur-sm`}
            style={viewportStyle}
            onClick={() => setShowMobileNav(false)}
          >
            <div
              className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl shadow-2xl p-5 max-h-[70vh] overflow-y-auto"
              style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-gray-800">Navigasi Soal</h3>
                <button onClick={() => setShowMobileNav(false)} className="p-1.5 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200"><X size={18} /></button>
              </div>
              <div className="flex items-center gap-2 mb-4">
                <div className="flex-1 bg-gray-200 h-2 rounded-full overflow-hidden">
                  <div className="bg-green-500 h-full rounded-full transition-all" style={{ width: `${(answeredCount / examData.soal.length) * 100}%` }}></div>
                </div>
                <span className="text-xs font-bold text-gray-500">{answeredCount}/{examData.soal.length}</span>
              </div>
              <div className="flex flex-col gap-4 mb-4">
                {(() => {
                  const grouped = examData.soal.reduce((acc: any, s: any) => {
                    const key = `${s.mapelId || ''}||${s.tipeSoal}`;
                    if (!acc[key]) acc[key] = [];
                    acc[key].push(s);
                    return acc;
                  }, {});
                  return Object.entries(grouped).map(([type, list]: [string, any]) => (
                    <div key={type}>
                      <h4 className="text-[10px] font-bold text-gray-500 mb-2 uppercase tracking-wide">
                        <span className="text-blue-600">{list[0].namaMapel || ''}</span>
                        {list[0].namaMapel ? ' — ' : ''}{type.split('||')[1]?.replace(/_/g, ' ') || type.replace(/_/g, ' ')}
                      </h4>
                      <div className="grid grid-cols-5 gap-2">
                        {list.map((s: any, idx: number) => {
                          const globalIdx = examData.soal.findIndex((x: any) => x.soalId === s.soalId);
                          const Active = currentIdx === globalIdx;
                          const Answered = isAnswered(s);
                          const Ragu = s.rpiId === "RAGU";
                          const curVer = currentVersions.current.get(s.soalId) || 0;
                          const savedVer = savedVersions.current.get(s.soalId) || 0;
                          const Unsaved = Answered && (savedVer < curVer);
                          
                          let cls = "h-12 w-full rounded-xl font-bold text-base flex items-center justify-center transition-all border-2 cursor-pointer shadow-sm active:scale-95 ";
                          if (Active) cls += "border-blue-600 ring-2 ring-blue-200 bg-white text-blue-700";
                          else if (Ragu) cls += "bg-orange-400 border-orange-500 text-white";
                          else if (Unsaved) cls += "bg-yellow-400 border-yellow-500 text-yellow-900 shadow-inner";
                          else if (Answered) cls += "bg-green-500 border-green-600 text-white";
                          else cls += "bg-white border-gray-200 text-gray-500";
                          return <button key={s.soalId} onClick={() => { setCurrentIdx(globalIdx); setShowMobileNav(false); }} className={cls}>{idx + 1}</button>;
                        })}
                      </div>
                    </div>
                  ));
                })()}
              </div>
              <button
                onClick={() => { setShowMobileNav(false); setShowSummary(true); }}
                className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 mb-4 shadow-sm"
              >
                <CheckCircle2 size={16} /> Selesai Ujian
              </button>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[10px] font-semibold text-gray-500 justify-center">
                <div className="flex items-center gap-1"><div className="w-3 h-3 bg-green-500 rounded border border-green-600"></div> Tersimpan</div>
                <div className="flex items-center gap-1"><div className="w-3 h-3 bg-yellow-400 rounded border border-yellow-500"></div> Belum Save</div>
                <div className="flex items-center gap-1"><div className="w-3 h-3 bg-orange-400 rounded border border-orange-500"></div> Ragu</div>
                <div className="flex items-center gap-1"><div className="w-3 h-3 bg-white rounded border-2 border-gray-200"></div> Belum</div>
              </div>
            </div>
          </div>
        )}

        {/* Soal Content */}
        <div
          className={`exam-font-scaled flex-1 min-h-0 overflow-y-auto ${isCompactLayout === false ? "w-4/5 p-8" : isCompactLayout === null ? "w-full lg:w-4/5 p-3 sm:p-4 lg:p-8" : "w-full p-3 sm:p-4"} mx-auto scroll-smooth pb-8`}
          data-scaled={examFontScale !== 1 ? "true" : "false"}
          style={{ "--exam-font-scale": examFontScale } as CSSProperties}
        >
          
          {failedSaveCount > 0 && (
            <div className="bg-red-50 border-l-4 border-red-500 p-3.5 sm:p-4 mb-3.5 md:mb-6 rounded-r-xl shadow-sm animate-pulse">
              <h3 className="font-bold text-sm text-red-700 mb-1 flex items-center gap-2">
                <AlertTriangle size={16} /> {failedSaveCount} jawaban belum tersimpan ke server.
              </h3>
              <p className="text-xs text-red-600">
                Sistem sedang mencoba mengirim ulang secara otomatis. Mohon periksa koneksi internet Anda atau pindah ke lokasi dengan sinyal yang lebih baik. Anda tidak bisa mengumpulkan jawaban sebelum semua tersimpan.
              </p>
            </div>
          )}

          {soal.perintah && (
            <div className="bg-blue-50 border-l-4 border-blue-600 p-3 sm:p-4 mb-3.5 md:mb-6 rounded-r-xl shadow-sm">
              <h3 className="font-bold text-xs sm:text-sm text-blue-900 mb-1 flex items-center gap-2">
                <Grid3X3 size={15} className="shrink-0" /> Arah Pengerjaan Bagian {readableType}
              </h3>
              <SoalText html={soal.perintah} className="text-sm text-blue-800 prose prose-sm max-w-none break-words" />
            </div>
          )}

          {/* Qiro'ah Parent Passage — ditampilkan jika soal ini adalah anak grup */}
          {soal.grupSoalId && (() => {
            const parentSoal = examData.soal.find((s: any) => s.soalId === soal.grupSoalId);
            if (!parentSoal) return null;
            return (
              <div className="bg-purple-50/50 rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 md:p-8 shadow-sm border-2 border-purple-200 mb-4 overflow-x-auto">
                <div className="flex items-center gap-2 mb-2.5 sm:mb-3">
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-1 rounded-md bg-purple-100 text-purple-600">Bacaan Qiro&apos;ah</span>
                </div>
                {parentSoal.gambarUrl && (
                  <div className="mb-4 flex justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={parentSoal.gambarUrl} alt="Bacaan" className="max-w-full max-h-[300px] rounded-xl border border-purple-200 shadow-sm" />
                  </div>
                )}
                <SoalText
                  html={parentSoal.pertanyaan}
                  className="text-base md:text-lg font-medium text-gray-800 leading-relaxed font-serif prose max-w-none block break-words"
                />
              </div>
            );
          })()}

          <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 md:p-8 shadow-sm border border-gray-100 mb-4 sm:mb-6 overflow-x-auto">
            {soal.gambarUrl && (
              <div className="mb-5 sm:mb-6 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={soal.gambarUrl} alt="Soal Image" className="max-w-full max-h-[300px] rounded-xl border border-gray-200 shadow-sm" />
              </div>
            )}
            <SoalText
              html={soal.pertanyaan}
              className="text-base md:text-xl font-medium text-gray-800 leading-relaxed font-serif prose max-w-none block break-words"
            />
          </div>

          <QuestionRenderer
            examKeyboard
            disabled={isSubmitting}
            soal={soal}
            onAnswer={(payload) => handleAnswerSubmit(soal.soalId, payload)}
          />
        </div>

        {/* Footer Navigation Area */}
        <div
          className="w-full shrink-0 bg-white border-t px-2.5 py-2.5 sm:p-4 flex gap-2 md:gap-4 justify-between items-center z-20 shadow-[0_-10px_40px_-5px_rgba(0,0,0,0.05)]"
          style={isCompactLayout === false ? undefined : {
            paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))",
            paddingLeft: "max(0.625rem, env(safe-area-inset-left))",
            paddingRight: "max(0.625rem, env(safe-area-inset-right))",
          }}
        >
          <button
            onClick={() => setCurrentIdx(Math.max(0, currentIdx - 1))}
            disabled={currentIdx === 0}
            className="px-2 sm:px-4 md:px-5 py-2.5 sm:py-3 rounded-xl bg-gray-100 font-bold text-gray-700 hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed transition flex gap-1 sm:gap-2 items-center flex-1 sm:flex-none justify-center text-xs sm:text-sm whitespace-nowrap"
          >
            <ChevronLeft size={17} className="shrink-0" /> <span className="hidden sm:inline">Soal</span> Sebelumnya
          </button>

          <button
            onClick={toggleRagu}
            className={`px-2.5 sm:px-4 md:px-5 py-2.5 sm:py-3 rounded-xl font-bold flex gap-1 sm:gap-2 items-center transition border flex-1 sm:flex-none justify-center text-xs sm:text-sm whitespace-nowrap ${soal.rpiId === 'RAGU' ? 'bg-orange-50 border-orange-300 text-orange-600' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`}
          >
            {soal.rpiId === 'RAGU' ? <CheckCircle2 size={15} className="shrink-0" /> : <AlertTriangle size={15} className="shrink-0" />}
            <span>Ragu<span className="hidden sm:inline">-Ragu</span></span>
          </button>

          <button
            onClick={() => {
              if (isLastQuestion) setShowSummary(true);
              else setCurrentIdx(Math.min(examData.soal.length - 1, currentIdx + 1));
            }}
            className="px-2 sm:px-4 md:px-5 py-2.5 sm:py-3 rounded-xl bg-blue-600 font-bold text-white hover:bg-blue-700 shadow-md shadow-blue-200 transition flex gap-1 sm:gap-2 items-center flex-1 sm:flex-none justify-center text-xs sm:text-sm whitespace-nowrap"
          >
            {isLastQuestion ? (
              <><span className="hidden sm:inline">Selesai</span> Akhiri <CheckCircle2 size={17} className="shrink-0" /></>
            ) : (
              <><span className="hidden sm:inline">Soal</span> Berikutnya <ChevronRight size={17} className="shrink-0" /></>
            )}
          </button>
        </div>
      </div>

      {/* RIGHT: Grid Navigasi Soal (Desktop >= 1024px visual viewport) */}
      <div className={`${isCompactLayout === true ? "hidden" : isCompactLayout === false ? "flex" : "hidden lg:flex"} flex-col w-80 lg:w-88 bg-white border-l h-full sticky top-0 shrink-0 shadow-[-5px_0_15px_-5px_rgba(0,0,0,0.02)]`}>
        <div className="p-5 border-b bg-gray-50/50">
          <h3 className="font-bold font-display text-gray-800">Navigasi Pengerjaan</h3>
          <div className="flex items-center gap-2 mt-2 pt-2 border-t">
            <div className="flex-1 bg-gray-200 h-2 rounded-full overflow-hidden">
              <div className="bg-green-500 h-full rounded-full transition-all" style={{ width: `${(answeredCount / examData.soal.length) * 100}%` }}></div>
            </div>
            <span className="text-xs font-bold text-gray-500">{answeredCount}/{examData.soal.length}</span>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <div className="flex flex-col gap-6">
            {(() => {
              const grouped = examData.soal.reduce((acc: any, s: any) => {
                const key = `${s.mapelId || ''}||${s.tipeSoal}`;
                if (!acc[key]) acc[key] = [];
                acc[key].push(s);
                return acc;
              }, {});
              return Object.entries(grouped).map(([type, list]: [string, any]) => (
                <div key={type}>
                  <h4 className="text-xs font-bold text-gray-500 mb-3 uppercase tracking-wider">
                    <span className="text-blue-600">{list[0].namaMapel || ''}</span>
                    {list[0].namaMapel ? ' — ' : ''}{type.split('||')[1]?.replace(/_/g, ' ') || type.replace(/_/g, ' ')}
                  </h4>
                  <div className="grid grid-cols-5 lg:grid-cols-6 gap-2 xl:gap-3">
                    {list.map((s: any, idx: number) => {
                      const globalIdx = examData.soal.findIndex((x: any) => x.soalId === s.soalId);
                      const Active = currentIdx === globalIdx;
                      const Answered = isAnswered(s);
                      const Ragu = s.rpiId === "RAGU";
                      const curVer = currentVersions.current.get(s.soalId) || 0;
                      const savedVer = savedVersions.current.get(s.soalId) || 0;
                      const Unsaved = Answered && (savedVer < curVer);

                      let classes = "h-10 w-full rounded-lg font-bold text-sm flex items-center justify-center transition-all border-2 cursor-pointer shadow-sm active:scale-95 text-center ";
                      if (Active) classes += "border-blue-600 ring-2 ring-blue-200 bg-white text-blue-700";
                      else if (Ragu) classes += "bg-orange-400 border-orange-500 text-white";
                      else if (Unsaved) classes += "bg-yellow-400 border-yellow-500 text-yellow-900 shadow-inner";
                      else if (Answered) classes += "bg-green-500 border-green-600 text-white";
                      else classes += "bg-white border-gray-200 text-gray-500 hover:border-gray-300";

                      return (
                        <button key={s.soalId} onClick={() => setCurrentIdx(globalIdx)} className={classes}>
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>

        <div className="p-4 border-t bg-gray-50 shrink-0">
          <div className="flex flex-col gap-2 mb-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-600"><div className="w-4 h-4 bg-green-500 rounded border border-green-600 shrink-0"></div> Tersimpan di Server</div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-600"><div className="w-4 h-4 bg-yellow-400 rounded border border-yellow-500 shrink-0"></div> Belum Tersimpan</div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-600"><div className="w-4 h-4 bg-orange-400 rounded border border-orange-500 shrink-0"></div> Ragu-ragu</div>
            <div className="flex items-center gap-2 text-xs font-semibold text-gray-600"><div className="w-4 h-4 bg-white rounded border-2 border-gray-200 shrink-0"></div> Belum Dijawab</div>
          </div>
          <button
            onClick={() => setShowSummary(true)}
            className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 shadow-md transition-colors"
          >
            Selesai Ujian
          </button>
        </div>
      </div>
    </div>
  );
}
