import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Flashlight, FlashlightOff, X, AlertCircle } from 'lucide-react';
import { playScannerBeep } from '../../utils/scannerAudio';

interface CameraBarcodeScannerProps {
  isOpen: boolean;
  onDetected: (code: string) => void;
  onClose: () => void;
  compact?: boolean;
}

type BarcodeDetectorInstance = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
};

type BarcodeDetectorCtor = {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
};

// Standard EAN-13 digit encoding tables
const L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const FIRST_DIGIT_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

function matchClosestDigit(modules: number[], unit: number, reverse = false): { digit: number; parity: 'L' | 'G' | 'R' } | null {
  const ordered = reverse ? [...modules].reverse() : modules;
  const total = ordered.reduce((s, v) => s + v, 0);
  if (total <= 0) return null;

  // Normalize to 7-module pattern
  const bits = ordered
    .map((m, idx) => {
      const len = Math.max(1, Math.min(4, Math.round((m / total) * 7)));
      // In EAN-13 L/G starts with 0 (space), R starts with 1 (bar), alternating runs
      return { idx, len };
    });

  const buildCandidate = (startBit: '0' | '1') => {
    let s = '';
    for (let i = 0; i < bits.length; i++) {
      const bitChar = (i % 2 === 0 ? startBit : startBit === '0' ? '1' : '0');
      s += bitChar.repeat(bits[i].len);
    }
    return s;
  };

  // Validate against unit Tolerance
  if (Math.abs(total / 7 - unit) / unit > 0.45) return null;

  const s0 = buildCandidate('0');
  if (s0.length === 7) {
    const lIdx = L_CODES.indexOf(s0);
    if (lIdx !== -1) return { digit: lIdx, parity: 'L' };
    const gIdx = G_CODES.indexOf(s0);
    if (gIdx !== -1) return { digit: gIdx, parity: 'G' };
  }

  const s1 = buildCandidate('1');
  if (s1.length === 7) {
    const rIdx = R_CODES.indexOf(s1);
    if (rIdx !== -1) return { digit: rIdx, parity: 'R' };
  }

  return null;
}

function verifyEan13Checksum(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(code[12]);
}

/**
 * Pure-TypeScript 1D EAN-13 scanline decoder fallback for browsers without native BarcodeDetector.
 */
function tryDecodeEan13FromImageData(imageData: ImageData): string | null {
  const { width, height, data } = imageData;
  const rows = [
    Math.floor(height * 0.25),
    Math.floor(height * 0.4),
    Math.floor(height * 0.5),
    Math.floor(height * 0.6),
    Math.floor(height * 0.75),
  ];

  for (const rowY of rows) {
    const luma = new Float32Array(width);
    let sum = 0;
    const rowOffset = rowY * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const y = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      luma[x] = y;
      sum += y;
    }

    // Adaptive local threshold using prefix sum window
    const prefix = new Float32Array(width + 1);
    for (let x = 0; x < width; x++) prefix[x + 1] = prefix[x] + luma[x];
    const halfWin = 24;
    const bin = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - halfWin);
      const right = Math.min(width - 1, x + halfWin);
      const avg = (prefix[right + 1] - prefix[left]) / (right - left + 1);
      bin[x] = luma[x] < avg * 0.92 ? 1 : 0; // 1 = dark bar, 0 = light space
    }

    // Extract alternating run lengths starting from first dark bar
    const runs: { bar: number; len: number }[] = [];
    let cur = bin[0];
    let len = 1;
    for (let x = 1; x < width; x++) {
      if (bin[x] === cur) {
        len++;
      } else {
        runs.push({ bar: cur, len });
        cur = bin[x];
        len = 1;
      }
    }
    runs.push({ bar: cur, len });

    // Scan for 59-run EAN-13 pattern starting on a bar:
    // Start (3) + Left 6*4 (24) + Center (5) + Right 6*4 (24) + End (3) = 59 runs
    for (let i = 0; i + 59 <= runs.length; i++) {
      if (runs[i].bar !== 1) continue;
      const s0 = runs[i].len;
      const s1 = runs[i + 1].len;
      const s2 = runs[i + 2].len;
      const unit = (s0 + s1 + s2) / 3;
      if (unit < 1.2 || unit > 12) continue;
      if (
        Math.abs(s0 - unit) > unit * 0.55 ||
        Math.abs(s1 - unit) > unit * 0.55 ||
        Math.abs(s2 - unit) > unit * 0.55
      ) {
        continue;
      }

      // Check center guard at i + 27..31 (01010 -> space bar space bar space)
      const cIdx = i + 27;
      if (runs[cIdx].bar !== 0) continue;
      const centerAvg =
        (runs[cIdx].len + runs[cIdx + 1].len + runs[cIdx + 2].len + runs[cIdx + 3].len + runs[cIdx + 4].len) / 5;
      if (Math.abs(centerAvg - unit) / unit > 0.45) continue;

      // Left 6 digits (runs i+3 .. i+26, starting on space)
      const leftDigits: number[] = [];
      let parityPattern = '';
      let valid = true;
      for (let d = 0; d < 6; d++) {
        const base = i + 3 + d * 4;
        const mods = [runs[base].len, runs[base + 1].len, runs[base + 2].len, runs[base + 3].len];
        const decoded = matchClosestDigit(mods, unit, false);
        if (!decoded || decoded.parity === 'R') {
          valid = false;
          break;
        }
        leftDigits.push(decoded.digit);
        parityPattern += decoded.parity;
      }
      if (!valid) continue;

      const firstDigit = FIRST_DIGIT_PARITY.indexOf(parityPattern);
      if (firstDigit === -1) continue;

      // Right 6 digits (runs i+32 .. i+55, starting on bar)
      const rightDigits: number[] = [];
      for (let d = 0; d < 6; d++) {
        const base = i + 32 + d * 4;
        const mods = [runs[base].len, runs[base + 1].len, runs[base + 2].len, runs[base + 3].len];
        const decoded = matchClosestDigit(mods, unit, false);
        if (!decoded || decoded.parity !== 'R') {
          valid = false;
          break;
        }
        rightDigits.push(decoded.digit);
      }
      if (!valid) continue;

      const candidate = `${firstDigit}${leftDigits.join('')}${rightDigits.join('')}`;
      if (verifyEan13Checksum(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

export const CameraBarcodeScanner: React.FC<CameraBarcodeScannerProps> = ({
  isOpen,
  onDetected,
  onClose,
  compact = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<BarcodeDetectorInstance | null>(null);
  const lastFallbackRef = useRef<{ code: string; count: number }>({ code: '', count: 0 });

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>('Align barcode or QR inside the green frame');

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setHasTorch(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    lastFallbackRef.current = { code: '', count: 0 };

    const initCamera = async () => {
      setErrorMsg(null);
      setStatusNote('Starting camera viewfinder...');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('Camera access requires HTTPS or localhost on a supported browser.');
        return;
      }

      try {
        stopStream();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const videoTrack = stream.getVideoTracks()[0];
        const caps = videoTrack?.getCapabilities ? (videoTrack.getCapabilities() as any) : null;
        setHasTorch(Boolean(caps?.torch));

        // Prepare native BarcodeDetector if available
        const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
        if (BD && !detectorRef.current) {
          try {
            const preferred = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];
            const supported = BD.getSupportedFormats
              ? await BD.getSupportedFormats()
              : preferred;
            const formats = preferred.filter((f) => supported.includes(f));
            detectorRef.current = new BD(formats.length > 0 ? { formats } : undefined);
          } catch {
            detectorRef.current = null;
          }
        }

        setStatusNote(
          detectorRef.current
            ? 'Scanner active — hold steady over barcode / QR'
            : '1D EAN-13 Optical Scanner active — align horizontally'
        );

        pollTimer = window.setInterval(async () => {
          if (cancelled || !videoRef.current || videoRef.current.readyState < 2) return;

          if (detectorRef.current) {
            try {
              const results = await detectorRef.current.detect(videoRef.current);
              const hit = results.find((r) => r.rawValue && r.rawValue.trim().length > 0);
              if (hit?.rawValue) {
                const code = hit.rawValue.trim();
                playScannerBeep();
                stopStream();
                onDetected(code);
                return;
              }
            } catch {
              // Fall back to canvas scanline below
            }
          }

          // Pure-TS 1D EAN-13 fallback on center ROI
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!canvas || !video.videoWidth || !video.videoHeight) return;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          const roiW = 640;
          const roiH = 160;
          if (canvas.width !== roiW) canvas.width = roiW;
          if (canvas.height !== roiH) canvas.height = roiH;

          const sx = Math.max(0, Math.floor(video.videoWidth * 0.1));
          const sw = Math.max(100, Math.floor(video.videoWidth * 0.8));
          const sy = Math.max(0, Math.floor(video.videoHeight * 0.35));
          const sh = Math.max(60, Math.floor(video.videoHeight * 0.3));
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, roiW, roiH);
          const imgData = ctx.getImageData(0, 0, roiW, roiH);
          const decoded = tryDecodeEan13FromImageData(imgData);

          if (decoded) {
            if (lastFallbackRef.current.code === decoded) {
              lastFallbackRef.current.count += 1;
            } else {
              lastFallbackRef.current = { code: decoded, count: 1 };
            }
            if (lastFallbackRef.current.count >= 2) {
              playScannerBeep();
              stopStream();
              onDetected(decoded);
            }
          }
        }, 180);
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(
            err?.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow camera access in browser settings and retry.'
              : 'Unable to start camera. Close other camera apps or enter barcode manually.'
          );
        }
      }
    };

    void initCamera();

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      stopStream();
    };
  }, [isOpen, facingMode]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !hasTorch) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as any] });
      setTorchOn(next);
    } catch {}
  };

  if (!isOpen) return null;

  return (
    <div className="rounded-xl overflow-hidden bg-slate-950 border border-emerald-500/60 shadow-lg flex flex-col">
      <div className={`relative w-full ${compact ? 'h-40 sm:h-48' : 'h-48 sm:h-56'} bg-black flex items-center justify-center`}>
        {errorMsg ? (
          <div className="p-4 text-center flex flex-col items-center gap-2 text-rose-300 max-w-xs">
            <AlertCircle className="w-7 h-7 text-rose-400" />
            <p className="text-xs font-semibold leading-snug">{errorMsg}</p>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            {/* Reticle overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-3/4 max-w-[280px] h-24 rounded-xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)] relative overflow-hidden">
                <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-0.5 bg-emerald-400 shadow-[0_0_10px_#34d399] animate-pulse" />
              </div>
            </div>
          </>
        )}

        {/* Top-right Controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
          {hasTorch && (
            <button
              type="button"
              onClick={handleToggleTorch}
              title={torchOn ? 'Turn Flash Off' : 'Turn Flash On'}
              className={`p-1.5 rounded-lg border text-white backdrop-blur-xs transition cursor-pointer ${
                torchOn
                  ? 'bg-amber-500/90 border-amber-300'
                  : 'bg-slate-900/75 border-slate-700 hover:bg-slate-800'
              }`}
            >
              {torchOn ? <Flashlight className="w-3.5 h-3.5" /> : <FlashlightOff className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            title="Switch Front / Rear Camera"
            className="p-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-800 border border-slate-700 text-white backdrop-blur-xs transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Camera Scanner"
            className="p-1.5 rounded-lg bg-rose-600/85 hover:bg-rose-600 border border-rose-400/50 text-white backdrop-blur-xs transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="px-3 py-1.5 bg-slate-900 text-slate-300 text-[11px] flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 truncate">
          <Camera className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">{statusNote}</span>
        </span>
        <span className="text-[10px] font-mono text-emerald-400 shrink-0">
          {facingMode === 'environment' ? 'REAR CAM' : 'FRONT CAM'}
        </span>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};
