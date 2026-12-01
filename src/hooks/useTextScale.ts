import { useCallback, useEffect, useState } from 'react';

export type TextScale = 'normal' | 'large' | 'xlarge';

const STORAGE_KEY = 'caudal_text_scale';
const EVENT_NAME = 'caudal-text-scale-change';

function isTouchOrStandaloneMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const phoneWidth = window.innerWidth <= 767;
  const tabletWidth = window.innerWidth <= 1023;
  return Boolean(phoneWidth || standalone || (coarse && tabletWidth));
}

export function getSavedTextScale(): TextScale {
  if (typeof window === 'undefined') return 'normal';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'normal' || raw === 'large' || raw === 'xlarge') {
      return raw;
    }
  } catch {
    // ignore storage access errors
  }
  // Default to 'large' on installed Android/iOS PWAs and mobile touch screens for better legibility
  return isTouchOrStandaloneMobile() ? 'large' : 'normal';
}

export function applyTextScaleToDocument(scale: TextScale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.textScale = scale;
}

export function initTextScale(): void {
  applyTextScaleToDocument(getSavedTextScale());
}

export function useTextScale() {
  const [scale, setScaleState] = useState<TextScale>(() => getSavedTextScale());

  useEffect(() => {
    applyTextScaleToDocument(scale);
  }, [scale]);

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<TextScale>).detail;
      if (next === 'normal' || next === 'large' || next === 'xlarge') {
        setScaleState(next);
      }
    };
    window.addEventListener(EVENT_NAME, onCustom);
    return () => window.removeEventListener(EVENT_NAME, onCustom);
  }, []);

  const setScale = useCallback((next: TextScale) => {
    setScaleState(next);
    applyTextScaleToDocument(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent<TextScale>(EVENT_NAME, { detail: next }));
  }, []);

  const cycleScale = useCallback(() => {
    const order: TextScale[] = ['normal', 'large', 'xlarge'];
    const idx = order.indexOf(scale);
    setScale(order[(idx + 1) % order.length]);
  }, [scale, setScale]);

  return { scale, setScale, cycleScale };
}
