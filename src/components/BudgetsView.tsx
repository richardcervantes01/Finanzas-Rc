import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import {
  ACCENT_COLORS,
  AccentColor,
  Budget,
  CategoryItem,
  CurrencyCode,
  LIMITS,
  Period,
  Transaction,
  computeBudgetBalances,
  formatMoney,
  formatPeriodRange,
  getCurrentMonthISO,
  getCurrencySymbol,
  getDaysInPeriod,
  getRemainingDaysInPeriod,
} from '../types/finance';
import { BudgetInput } from '../lib/financeService';

interface BudgetsViewProps {
  activePeriod: Period | null;
  budgets: Budget[];
  transactions: Transaction[];
  categories: CategoryItem[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  onCreateBudget: (input: BudgetInput) => Promise<void>;
  onUpdateBudget: (id: string, input: BudgetInput) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
  onAddExpenseForBudget: (budgetId: string) => void;
  onOpenBalancesTab: () => void;
}

export function BudgetsView({
  activePeriod,
  budgets,
  transactions,
  categories,
  currency,
  hideAmounts,
  onCreateBudget,
  onUpdateBudget,
  onDeleteBudget,
  onAddExpenseForBudget,
  onOpenBalancesTab,
}: BudgetsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [tagName, setTagName] = useState('');
  const [categoryId, setCategoryId] = useState('custom_tag');
  const [periodScope, setPeriodScope] = useState<'current' | 'all'>('current');
  const [limitAmount, setLimitAmount] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [color, setColor] = useState<AccentColor>('emerald');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  const remainingDays = useMemo(() => {
    if (!activePeriod) return 30;
    return Math.max(1, getRemainingDaysInPeriod(activePeriod.startDate, activePeriod.endDate));
  }, [activePeriod]);

  const totalPeriodDays = useMemo(() => {
    if (!activePeriod) return 30;
    return getDaysInPeriod(activePeriod.startDate, activePeriod.endDate);
  }, [activePeriod]);

  const budgetSummaries = useMemo(
    () => computeBudgetBalances(budgets, transactions),
    [budgets, transactions]
  );

  const totals = useMemo(() => {
    const totalAssigned = budgetSummaries.reduce((s, b) => s + b.initialAmount, 0);
    const totalDeducted = budgetSummaries.reduce((s, b) => s + b.totalSpent, 0);
    const totalRemaining = Number((totalAssigned - totalDeducted).toFixed(2));
    const dailySafe = totalRemaining > 0 ? totalRemaining / remainingDays : 0;
    return { totalAssigned, totalDeducted, totalRemaining, dailySafe };
  }, [budgetSummaries, remainingDays]);

  const openCreate = () => {
    setEditing(null);
    setTagName('');
    setCategoryId('custom_tag');
    setPeriodScope(activePeriod ? 'current' : 'all');
    setLimitAmount('');
    setAlertThreshold('80');
    setColor('emerald');
    setNotes('');
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setTagName(b.categoryName);
    setCategoryId(b.categoryId);
    setPeriodScope(b.periodId && b.periodId !== 'all' ? 'current' : 'all');
    setLimitAmount(String(b.limitAmount));
    setAlertThreshold(String(b.alertThreshold));
    setColor(b.color || 'emerald');
    setNotes(b.notes || '');
    setError(null);
    setFormOpen(true);
  };

  const handleCategoryChange = (nextCatId: string) => {
    setCategoryId(nextCatId);
    if (nextCatId === 'global') {
      if (!tagName.trim()) setTagName('Presupuesto General');
    } else if (nextCatId !== 'custom_tag') {
      const found = expenseCategories.find((c) => c.id === nextCatId);
      if (found) {
        setTagName(found.name);
        setColor(found.color || 'emerald');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = tagName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX);
    if (!cleanName) {
      setError('Escribe un nombre para la etiqueta de presupuesto (ej. Alimentación, Alquiler).');
      return;
    }
    const parsedLimit = parseFloat(limitAmount.replace(',', '.'));
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      setError('Ingresa un monto inicial mayor a 0.');
      return;
    }
    const parsedAlert = Math.max(10, Math.min(100, parseInt(alertThreshold, 10) || 80));
    const resolvedPeriodId =
      periodScope === 'current' && activePeriod ? activePeriod.id : 'all';
    const resolvedCatId =
      categoryId === 'custom_tag'
        ? `btag_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32)}`
        : categoryId;

    setSaving(true);
    try {
      const payload: BudgetInput = {
        periodId: resolvedPeriodId,
        categoryId: resolvedCatId,
        categoryName: cleanName,
        month: activePeriod ? activePeriod.startDate.slice(0, 7) : getCurrentMonthISO(),
        limitAmount: Number(parsedLimit.toFixed(2)),
        alertThreshold: parsedAlert,
        color,
        notes: notes.trim().slice(0, LIMITS.BUDGET_NOTES_MAX),
      };
      if (editing) {
        await onUpdateBudget(editing.id, payload);
      } else {
        await onCreateBudget(payload);
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el presupuesto.');
    } finally {
      setSaving(false);
    }
  };

  const symbol = getCurrencySymbol(currency);

  return (
    <div className="space-y-6">
      {/* Top Overview Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Presupuesto total asignado</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {formatMoney(totals.totalAssigned, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {budgetSummaries.length}{' '}
            {budgetSummaries.length === 1 ? 'etiqueta de presupuesto' : 'etiquetas de presupuesto'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total descontado en este período</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-rose-700">
            -{formatMoney(totals.totalDeducted, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activePeriod
              ? `${formatPeriodRange(activePeriod.startDate, activePeriod.endDate)} (${totalPeriodDays} días)`
              : 'Todos los períodos'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Saldo restante disponible</p>
          <p
            className={`mt-2 text-2xl font-mono-num font-semibold ${
              totals.totalRemaining >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(totals.totalRemaining, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono-num">
            {totals.totalRemaining > 0
              ? `Margen: ${formatMoney(totals.dailySafe, currency, hideAmounts)} / día (${remainingDays} días rest.)`
              : 'Sin margen disponible en este período'}
          </p>
        </div>
      </div>

      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Etiquetas de presupuesto {activePeriod ? `— ${activePeriod.name}` : ''}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Crea etiquetas con monto inicial; cada gasto asociado rebaja su saldo y queda ordenado en Control de Saldos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenBalancesTab}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            Ver Control de Saldos
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Nueva etiqueta de presupuesto
          </button>
        </div>
      </div>

      {/* Inline Create/Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-300 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {editing ? 'Editar etiqueta de presupuesto' : 'Nueva etiqueta de presupuesto'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="bgt-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nombre de la etiqueta
              </label>
              <input
                id="bgt-name"
                type="text"
                required
                maxLength={LIMITS.CATEGORY_NAME_MAX}
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="Ej. Alimentación, Alquiler, Salidas"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="bgt-limit" className="block text-xs font-medium text-slate-700 mb-1.5">
                Monto inicial ({symbol})
              </label>
              <input
                id="bgt-limit"
                type="number"
                step="0.01"
                min="1"
                required
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                placeholder="Ej. 1000.00"
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="bgt-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                Vincular a categoría (opcional)
              </label>
              <select
                id="bgt-cat"
                value={categoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="custom_tag">Etiqueta libre independiente</option>
                <option value="global">Global (todos los gastos del período)</option>
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bgt-scope" className="block text-xs font-medium text-slate-700 mb-1.5">
                Aplica al período
              </label>
              <select
                id="bgt-scope"
                value={periodScope}
                onChange={(e) => setPeriodScope(e.target.value as 'current' | 'all')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
              >
                {activePeriod && (
                  <option value="current">Solo {activePeriod.name}</option>
                )}
                <option value="all">Todos los períodos (recurrente)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">Color identificador</span>
              <div className="flex flex-wrap gap-2">
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setColor(c.id)}
                    aria-label={c.label}
                    title={c.label}
                    className={`w-6 h-6 rounded-md cursor-pointer transition-transform ${
                      color === c.id ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : ''
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="bgt-alert" className="block text-xs font-medium text-slate-700 mb-1.5">
                Alerta al consumir (%)
              </label>
              <input
                id="bgt-alert"
                type="number"
                min="10"
                max="100"
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="bgt-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Observación (opcional)
              </label>
              <input
                id="bgt-notes"
                type="text"
                maxLength={LIMITS.BUDGET_NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Incluye mercado semanal"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Guardando...' : editing ? 'Actualizar etiqueta' : 'Guardar etiqueta'}
            </button>
          </div>
        </form>
      )}

      {/* Budget Tags Grid */}
      {budgetSummaries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No tienes etiquetas de presupuesto en este período
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Crea etiquetas como Alimentación, Alquiler, Transporte o Servicios con un monto inicial. Cada gasto que registres irá descontando su saldo automáticamente.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Crear primera etiqueta de presupuesto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {budgetSummaries.map((s) => {
            const b = s.budget;
            const clampedPct = Math.min(100, s.percentUsed);
            const accentHex = ACCENT_COLORS.find((c) => c.id === b.color)?.hex || '#059669';
            const barColor =
              s.percentUsed >= 100
                ? 'bg-rose-600'
                : s.percentUsed >= b.alertThreshold
                ? 'bg-amber-500'
                : 'bg-emerald-600';
            const statusTextColor =
              s.percentUsed >= 100
                ? 'text-rose-700'
                : s.percentUsed >= b.alertThreshold
                ? 'text-amber-700'
                : 'text-emerald-700';
            const dailySafe = s.remainingAmount > 0 ? s.remainingAmount / remainingDays : 0;

            return (
              <div
                key={b.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 rounded-xs mt-1 shrink-0"
                      style={{ backgroundColor: accentHex }}
                    />
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-semibold text-slate-900 truncate">
                        {b.categoryName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {b.periodId === 'all' ? 'Todos los períodos' : activePeriod?.name || 'Período actual'}
                        {' · '}
                        {s.entries.length} {s.entries.length === 1 ? 'descuento' : 'descuentos'}
                        {' · '}Alerta {b.alertThreshold}%
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {confirmDeleteId === b.id ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteBudget(b.id);
                            setConfirmDeleteId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-rose-600 rounded hover:bg-rose-700 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Borrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(b)}
                          aria-label="Editar etiqueta de presupuesto"
                          className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(b.id)}
                          aria-label="Eliminar etiqueta de presupuesto"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Key Amounts Strip: Initial -> Deducted -> Remaining */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 font-mono-num">
                  <div>
                    <p className="text-[11px] font-sans text-slate-400">Inicial</p>
                    <p className="text-xs font-semibold text-slate-800 mt-0.5">
                      {formatMoney(s.initialAmount, currency, hideAmounts)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-400">Rebajado</p>
                    <p className="text-xs font-semibold text-rose-700 mt-0.5">
                      -{formatMoney(s.totalSpent, currency, hideAmounts)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-sans text-slate-400">Saldo restante</p>
                    <p
                      className={`text-sm font-semibold mt-0.5 ${
                        s.remainingAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(s.remainingAmount, currency, hideAmounts)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${clampedPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono-num">
                    <span className={`font-sans font-medium ${statusTextColor}`}>
                      {s.status} ({s.percentUsed.toFixed(0)}%)
                    </span>
                    <span className="text-slate-500">
                      {s.remainingAmount > 0
                        ? `${formatMoney(dailySafe, currency, hideAmounts)} / día`
                        : 'Sin saldo diario'}
                    </span>
                  </div>
                </div>

                {b.notes && <p className="text-xs text-slate-500">{b.notes}</p>}

                {/* Direct Action Row */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onAddExpenseForBudget(b.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Descontar gasto
                  </button>
                  <button
                    type="button"
                    onClick={onOpenBalancesTab}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Ver rebajas →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
