import { useEffect, useRef } from 'react';
import { playScannerBeep } from '../utils/scannerAudio';

interface UseBarcodeScannerOptions {
  onScan: (barcode: string) => boolean | void; // return true if item was matched/added, false otherwise
  enabled?: boolean;
  maxIntervalMs?: number; // Maximum ms between keystrokes to qualify as a hardware scanner wedge
  minLength?: number;
}

export function useBarcodeScanner({
  onScan,
  enabled = true,
  maxIntervalMs = 100,
  minLength = 4,
}: UseBarcodeScannerOptions) {
  const bufferRef = useRef<string>('');
  const firstTimeRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const idleTimerRef = useRef<number | null>(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    const resetBuffer = () => {
      clearIdleTimer();
      bufferRef.current = '';
      firstTimeRef.current = 0;
    };

    if (!enabled) {
      resetBuffer();
      return;
    }

    const emitScan = (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      const handled = onScanRef.current(code);
      if (handled !== false) {
        playScannerBeep('success');
      } else {
        playScannerBeep('alert');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Skip when user or scanner is focused in an editable field (e.g., search omnibox handles its own scans)
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
      ) {
        resetBuffer();
        return;
      }

      // Ignore functional modifier shortcuts (Ctrl, Alt, Meta), but keep buffer for Shift/CapsLock
      if (e.ctrlKey || e.altKey || e.metaKey) {
        resetBuffer();
        return;
      }
      if (e.key === 'Shift' || e.key === 'CapsLock') {
        return;
      }

      const now = Date.now();
      const timeDiff = now - lastTimeRef.current;
      lastTimeRef.current = now;

      // Handle Enter (scanner terminating character)
      if (e.key === 'Enter') {
        clearIdleTimer();
        const scannedCode = bufferRef.current.trim();
        const span = firstTimeRef.current > 0 ? now - firstTimeRef.current : 0;
        const avgInterval = scannedCode.length > 1 ? span / (scannedCode.length - 1) : 0;
        resetBuffer();

        if (scannedCode.length >= minLength && avgInterval <= maxIntervalMs) {
          e.preventDefault();
          e.stopPropagation();
          emitScan(scannedCode);
        }
        return;
      }

      // If previous keystroke was too slow, reset buffer to start fresh
      if (timeDiff > maxIntervalMs && bufferRef.current.length > 0) {
        resetBuffer();
      }

      // Accumulate printable single characters
      if (e.key.length === 1) {
        if (bufferRef.current.length === 0) {
          firstTimeRef.current = now;
        }
        bufferRef.current += e.key;

        if (bufferRef.current.length > 80) {
          resetBuffer();
          return;
        }

        // Idle flush for scanners configured without a trailing Enter key
        clearIdleTimer();
        if (bufferRef.current.length >= 6) {
          idleTimerRef.current = window.setTimeout(() => {
            idleTimerRef.current = null;
            const code = bufferRef.current.trim();
            const endTs = lastTimeRef.current;
            const span = firstTimeRef.current > 0 ? endTs - firstTimeRef.current : 0;
            const avgInterval = code.length > 1 ? span / (code.length - 1) : 0;
            bufferRef.current = '';
            firstTimeRef.current = 0;

            if (code.length >= 6 && avgInterval <= maxIntervalMs) {
              emitScan(code);
            }
          }, 120);
        }
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        resetBuffer();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      clearIdleTimer();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [enabled, maxIntervalMs, minLength]);
}

