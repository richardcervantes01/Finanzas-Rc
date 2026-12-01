import React, { useEffect, useRef, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { THEME_PALETTES, ThemePaletteId, useThemePalette } from '../hooks/useThemePalette';

interface ThemePaletteControlProps {
  compact?: boolean;
  className?: string;
}

export function ThemePaletteControl({
  compact = false,
  className = '',
}: ThemePaletteControlProps) {
  const { palette, setPalette, currentOption } = useThemePalette();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleSelect = (id: ThemePaletteId) => {
    setPalette(id);
    setOpen(false);
  };

  if (compact) {
    return (
      <div ref={containerRef} className={`relative ${className}`}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          title={`Paleta de color: ${currentOption.label}`}
          aria-label={`Cambiar paleta de color (actual: ${currentOption.label})`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Palette className="w-3.5 h-3.5 text-slate-600" />
          <span
            aria-hidden="true"
            className="w-3.5 h-3.5 rounded-sm border border-black/15 shrink-0"
            style={{
              background: `linear-gradient(135deg, ${currentOption.primaryHex} 50%, ${currentOption.accentHex} 50%)`,
            }}
          />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 z-50 space-y-2"
          >
            <p className="px-1.5 text-xs font-semibold text-slate-700">
              Paleta de colores
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_PALETTES.map((opt) => {
                const active = opt.id === palette;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => handleSelect(opt.id)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-4 h-4 rounded-sm border border-black/15 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${opt.primaryHex} 50%, ${opt.accentHex} 50%)`,
                      }}
                    />
                    <span className="truncate flex-1">{opt.label}</span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <Palette className="w-3.5 h-3.5 text-slate-500" />
          Paleta de colores
        </span>
        <span className="text-xs text-slate-500">{currentOption.label}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {THEME_PALETTES.map((opt) => {
          const active = opt.id === palette;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPalette(opt.id)}
              aria-pressed={active}
              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer text-left ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-sm border border-black/15 shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${opt.primaryHex} 50%, ${opt.accentHex} 50%)`,
                }}
              />
              <span className="truncate flex-1">{opt.label}</span>
              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
