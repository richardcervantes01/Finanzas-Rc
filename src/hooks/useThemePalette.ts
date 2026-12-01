import { useCallback, useEffect, useState } from 'react';

export type ThemePaletteId =
  | 'esmeralda'
  | 'oceano'
  | 'indigo'
  | 'terracota'
  | 'bosque'
  | 'ciruela';

export interface ThemePaletteOption {
  id: ThemePaletteId;
  label: string;
  primaryHex: string;
  accentHex: string;
  canvasHex: string;
}

export const THEME_PALETTES: ThemePaletteOption[] = [
  {
    id: 'esmeralda',
    label: 'Esmeralda',
    primaryHex: '#0f172a',
    accentHex: '#059669',
    canvasHex: '#f8fafc',
  },
  {
    id: 'oceano',
    label: 'Océano',
    primaryHex: '#0c2440',
    accentHex: '#0284c7',
    canvasHex: '#f3f7fc',
  },
  {
    id: 'indigo',
    label: 'Índigo',
    primaryHex: '#1e1b4b',
    accentHex: '#4f46e5',
    canvasHex: '#f5f6fc',
  },
  {
    id: 'terracota',
    label: 'Terracota',
    primaryHex: '#291f1b',
    accentHex: '#c2410c',
    canvasHex: '#faf7f4',
  },
  {
    id: 'bosque',
    label: 'Bosque',
    primaryHex: '#132a23',
    accentHex: '#0d9488',
    canvasHex: '#f3f8f6',
  },
  {
    id: 'ciruela',
    label: 'Ciruela',
    primaryHex: '#2e1736',
    accentHex: '#9333ea',
    canvasHex: '#faf6fb',
  },
];

const STORAGE_KEY = 'caudal_theme_palette';
const EVENT_NAME = 'caudal-theme-palette-change';

function isValidPalette(value: string | null): value is ThemePaletteId {
  return THEME_PALETTES.some((p) => p.id === value);
}

export function getSavedThemePalette(): ThemePaletteId {
  if (typeof window === 'undefined') return 'esmeralda';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isValidPalette(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'esmeralda';
}

export function applyThemePaletteToDocument(paletteId: ThemePaletteId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.palette = paletteId;
  const meta = document.querySelector('meta[name="theme-color"]');
  const option = THEME_PALETTES.find((p) => p.id === paletteId);
  if (meta && option) {
    meta.setAttribute('content', option.primaryHex);
  }
}

export function initThemePalette(): void {
  applyThemePaletteToDocument(getSavedThemePalette());
}

export function useThemePalette() {
  const [palette, setPaletteState] = useState<ThemePaletteId>(() => getSavedThemePalette());

  useEffect(() => {
    applyThemePaletteToDocument(palette);
  }, [palette]);

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<ThemePaletteId>).detail;
      if (isValidPalette(next)) {
        setPaletteState(next);
      }
    };
    window.addEventListener(EVENT_NAME, onCustom);
    return () => window.removeEventListener(EVENT_NAME, onCustom);
  }, []);

  const setPalette = useCallback((next: ThemePaletteId) => {
    setPaletteState(next);
    applyThemePaletteToDocument(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent<ThemePaletteId>(EVENT_NAME, { detail: next }));
  }, []);

  const currentOption = THEME_PALETTES.find((p) => p.id === palette) || THEME_PALETTES[0];

  return { palette, setPalette, currentOption, palettes: THEME_PALETTES };
}
