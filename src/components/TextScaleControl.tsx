import React from 'react';
import { Type } from 'lucide-react';
import { TextScale, useTextScale } from '../hooks/useTextScale';

const OPTIONS: { id: TextScale; label: string; short: string }[] = [
  { id: 'normal', label: 'Normal', short: 'A' },
  { id: 'large', label: 'Grande', short: 'A+' },
  { id: 'xlarge', label: 'Muy grande', short: 'A++' },
];

interface TextScaleControlProps {
  compact?: boolean;
  className?: string;
}

export function TextScaleControl({ compact = false, className = '' }: TextScaleControlProps) {
  const { scale, setScale, cycleScale } = useTextScale();
  const current = OPTIONS.find((o) => o.id === scale) || OPTIONS[0];

  if (compact) {
    return (
      <button
        type="button"
        onClick={cycleScale}
        title={`Tamaño de letra: ${current.label} (toca para cambiar)`}
        aria-label={`Cambiar tamaño de letra (actual: ${current.label})`}
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
      >
        <Type className="w-3.5 h-3.5 text-slate-500" />
        <span>{current.short}</span>
      </button>
    );
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <Type className="w-3.5 h-3.5 text-slate-500" />
          Tamaño de letra
        </span>
        <span className="text-[11px] text-slate-500">{current.label}</span>
      </div>
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
        {OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setScale(opt.id)}
            className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              scale === opt.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
