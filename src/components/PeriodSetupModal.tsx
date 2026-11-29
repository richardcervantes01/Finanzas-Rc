import React, { useEffect, useState } from 'react';
import { Calendar, Check, LogOut, Trash2, X } from 'lucide-react';
import {
  LIMITS,
  Period,
  formatDisplayDate,
  formatMonthLabel,
  getCurrentMonthISO,
  getDaysInPeriod,
  getMonthDateRange,
  getTodayISO,
} from '../types/finance';
import { PeriodInput } from '../lib/financeService';

interface PeriodSetupModalProps {
  open: boolean;
  mode: 'onboarding' | 'modal';
  editingPeriod?: Period | null;
  canDelete?: boolean;
  onClose?: () => void;
  onSave: (input: PeriodInput, editingId?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onSignOut?: () => void;
}

function getQuickPresets() {
  const ym = getCurrentMonthISO();
  const monthRange = getMonthDateRange(ym);
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();

  const today = new Date();
  const weekEnd = new Date(today);
  weekEnd.setDate(today.getDate() + 6);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  return [
    {
      label: 'Mes completo',
      name: formatMonthLabel(ym),
      startDate: monthRange.startDate,
      endDate: monthRange.endDate,
    },
    {
      label: '1ra quincena',
      name: `1ra Quincena ${formatMonthLabel(ym)}`,
      startDate: `${ym}-01`,
      endDate: `${ym}-15`,
    },
    {
      label: '2da quincena',
      name: `2da Quincena ${formatMonthLabel(ym)}`,
      startDate: `${ym}-16`,
      endDate: `${ym}-${String(lastDay).padStart(2, '0')}`,
    },
    {
      label: 'Próximos 7 días',
      name: `Semana del ${formatDisplayDate(getTodayISO())}`,
      startDate: fmt(today),
      endDate: fmt(weekEnd),
    },
  ];
}

export function PeriodSetupModal({
  open,
  mode,
  editingPeriod,
  canDelete = false,
  onClose,
  onSave,
  onDelete,
  onSignOut,
}: PeriodSetupModalProps) {
  const presets = getQuickPresets();
  const defaultRange = getMonthDateRange();

  const [name, setName] = useState(defaultRange.label);
  const [startDate, setStartDate] = useState(defaultRange.startDate);
  const [endDate, setEndDate] = useState(defaultRange.endDate);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingPeriod) {
      setName(editingPeriod.name);
      setStartDate(editingPeriod.startDate);
      setEndDate(editingPeriod.endDate);
      setNotes(editingPeriod.notes || '');
    } else {
      const range = getMonthDateRange();
      setName(range.label);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
      setNotes('');
    }
  }, [open, editingPeriod]);

  if (!open) return null;

  const isDateRangeValid =
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(endDate) &&
    endDate >= startDate;
  const totalDays = isDateRangeValid ? getDaysInPeriod(startDate, endDate) : 0;

  const applyPreset = (preset: { name: string; startDate: string; endDate: string }) => {
    setName(preset.name);
    setStartDate(preset.startDate);
    setEndDate(preset.endDate);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Asigna un nombre para identificar este período.');
      return;
    }
    if (!isDateRangeValid) {
      setError('La fecha de fin debe ser igual o posterior a la fecha de inicio.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim().slice(0, LIMITS.PERIOD_NAME_MAX),
          startDate,
          endDate,
          isActive: true,
          notes: notes.trim().slice(0, LIMITS.BUDGET_NOTES_MAX),
        },
        editingPeriod?.id
      );
      if (mode === 'modal' && onClose) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el período.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPeriod || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingPeriod.id);
      if (onClose) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el período.');
    } finally {
      setSaving(false);
    }
  };

  const card = (
    <div
      className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 mb-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>{mode === 'onboarding' ? 'Paso inicial obligatorio' : 'Configuración de período'}</span>
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 tracking-tight">
            {mode === 'onboarding'
              ? 'Define tu período de inicio y fin'
              : editingPeriod
              ? 'Editar período financiero'
              : 'Crear nuevo período'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            {mode === 'onboarding'
              ? 'Antes de empezar, indícanos el rango de fechas. Tus presupuestos, etiquetas de saldo y gastos se calcularán en base a este período.'
              : 'Todos los indicadores, presupuestos y rebajas se filtrarán y calcularán según estas fechas.'}
          </p>
        </div>
        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        {/* Quick Presets */}
        <div>
          <span className="block text-xs font-medium text-slate-600 mb-2">
            Atajos rápidos
          </span>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Period Name */}
        <div>
          <label htmlFor="per-name" className="block text-xs font-medium text-slate-700 mb-1.5">
            Nombre del período
          </label>
          <input
            id="per-name"
            type="text"
            required
            maxLength={LIMITS.PERIOD_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Noviembre 2026, Quincena 1, Presupuesto Viaje..."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>

        {/* Start & End Dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="per-start" className="block text-xs font-medium text-slate-700 mb-1.5">
              Fecha de inicio
            </label>
            <input
              id="per-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="per-end" className="block text-xs font-medium text-slate-700 mb-1.5">
              Fecha de fin
            </label>
            <input
              id="per-end"
              type="date"
              required
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Duration Preview */}
        <div className="px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-600">
            {isDateRangeValid
              ? `Del ${formatDisplayDate(startDate)} al ${formatDisplayDate(endDate)}`
              : 'Rango de fechas inválido'}
          </span>
          <span className="font-mono-num font-semibold text-slate-900">
            {isDateRangeValid ? `${totalDays} ${totalDays === 1 ? 'día' : 'días'}` : '—'}
          </span>
        </div>

        {/* Optional Notes */}
        <div>
          <label htmlFor="per-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
            Objetivo o nota del período (opcional)
          </label>
          <input
            id="per-notes"
            type="text"
            maxLength={LIMITS.BUDGET_NOTES_MAX}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Ahorrar 20% del ingreso y controlar gastos en comida"
            className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
          />
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          {mode === 'onboarding' && onSignOut ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          ) : editingPeriod && canDelete && onDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Confirmar eliminar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 hover:text-rose-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar período
              </button>
            )
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2.5">
            {mode === 'modal' && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={saving || !isDateRangeValid}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving
                ? 'Guardando...'
                : mode === 'onboarding'
                ? 'Iniciar período financiero'
                : editingPeriod
                ? 'Guardar cambios'
                : 'Crear y activar período'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  if (mode === 'onboarding') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="mb-5 text-center">
          <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Caudal
          </span>
        </div>
        {card}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      {card}
    </div>
  );
}
