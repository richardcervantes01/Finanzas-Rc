import React, { useMemo, useState } from 'react';
import { Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import {
  Budget,
  CategoryItem,
  CurrencyCode,
  LIMITS,
  Transaction,
  formatMoney,
  formatMonthLabel,
  getCurrentMonthISO,
  getCurrencySymbol,
} from '../types/finance';
import { BudgetInput } from '../lib/financeService';

interface BudgetsViewProps {
  budgets: Budget[];
  transactions: Transaction[];
  categories: CategoryItem[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  selectedMonth: string; // 'YYYY-MM' or 'all'
  onCreateBudget: (input: BudgetInput) => Promise<void>;
  onUpdateBudget: (id: string, input: BudgetInput) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
}

export function BudgetsView({
  budgets,
  transactions,
  categories,
  currency,
  hideAmounts,
  selectedMonth,
  onCreateBudget,
  onUpdateBudget,
  onDeleteBudget,
}: BudgetsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [categoryId, setCategoryId] = useState('global');
  const [month, setMonth] = useState('monthly');
  const [limitAmount, setLimitAmount] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  const referenceMonth = selectedMonth === 'all' ? getCurrentMonthISO() : selectedMonth;

  // Days remaining in current month for daily budget calculation
  const daysRemainingInMonth = useMemo(() => {
    const now = new Date();
    const [y, m] = referenceMonth.split('-').map(Number);
    const totalDays = new Date(y, m, 0).getDate();
    if (y === now.getFullYear() && m === now.getMonth() + 1) {
      return Math.max(1, totalDays - now.getDate() + 1);
    }
    return totalDays;
  }, [referenceMonth]);

  const monthExpenses = useMemo(
    () =>
      transactions.filter(
        (t) => t.type === 'expense' && t.date.startsWith(referenceMonth)
      ),
    [transactions, referenceMonth]
  );

  const totalMonthExpense = useMemo(
    () => monthExpenses.reduce((s, t) => s + t.amount, 0),
    [monthExpenses]
  );

  const budgetStats = useMemo(() => {
    return budgets
      .filter((b) => b.month === 'monthly' || b.month === referenceMonth)
      .map((b) => {
        const spent =
          b.categoryId === 'global'
            ? totalMonthExpense
            : monthExpenses
                .filter((t) => t.categoryId === b.categoryId)
                .reduce((s, t) => s + t.amount, 0);
        const remaining = b.limitAmount - spent;
        const pct = b.limitAmount > 0 ? (spent / b.limitAmount) * 100 : 0;
        const dailySafe = remaining > 0 ? remaining / daysRemainingInMonth : 0;
        const status =
          pct >= 100
            ? 'Excedido'
            : pct >= b.alertThreshold
            ? 'Cerca del límite'
            : 'Dentro de límite';
        return { ...b, spent, remaining, pct, dailySafe, status };
      })
      .sort((a, b) => (a.categoryId === 'global' ? -1 : b.categoryId === 'global' ? 1 : b.pct - a.pct));
  }, [budgets, monthExpenses, totalMonthExpense, referenceMonth, daysRemainingInMonth]);

  const globalBudget = budgetStats.find((b) => b.categoryId === 'global');
  const sumCategoryBudgets = budgetStats
    .filter((b) => b.categoryId !== 'global')
    .reduce((s, b) => s + b.limitAmount, 0);

  const openCreate = () => {
    setEditing(null);
    setCategoryId('global');
    setMonth('monthly');
    setLimitAmount('');
    setAlertThreshold('80');
    setNotes('');
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setCategoryId(b.categoryId);
    setMonth(b.month);
    setLimitAmount(String(b.limitAmount));
    setAlertThreshold(String(b.alertThreshold));
    setNotes(b.notes || '');
    setError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedLimit = parseFloat(limitAmount.replace(',', '.'));
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      setError('Ingresa un límite presupuestal mayor a 0.');
      return;
    }
    const parsedAlert = Math.max(10, Math.min(100, parseInt(alertThreshold, 10) || 80));
    const catName =
      categoryId === 'global'
        ? 'Presupuesto Global Mensual'
        : expenseCategories.find((c) => c.id === categoryId)?.name || 'Categoría';

    setSaving(true);
    try {
      const payload: BudgetInput = {
        categoryId,
        categoryName: catName,
        month,
        limitAmount: Number(parsedLimit.toFixed(2)),
        alertThreshold: parsedAlert,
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
          <p className="text-xs text-slate-500">Gasto acumulado ({formatMonthLabel(referenceMonth)})</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {formatMoney(totalMonthExpense, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {monthExpenses.length} {monthExpenses.length === 1 ? 'gasto registrado' : 'gastos registrados'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">
            {globalBudget ? 'Presupuesto global mensual' : 'Suma de presupuestos por categoría'}
          </p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {formatMoney(globalBudget ? globalBudget.limitAmount : sumCategoryBudgets, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {budgetStats.length} {budgetStats.length === 1 ? 'presupuesto activo' : 'presupuestos activos'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Margen diario disponible</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-emerald-700">
            {globalBudget
              ? formatMoney(globalBudget.dailySafe, currency, hideAmounts)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {globalBudget
              ? `Para los próximos ${daysRemainingInMonth} días del mes`
              : 'Crea un presupuesto global para calcular tu margen diario'}
          </p>
        </div>
      </div>

      {/* Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Presupuestos de {formatMonthLabel(referenceMonth)}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Define topes por categoría o un límite global para recibir alertas antes de excederte.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Nuevo presupuesto
        </button>
      </div>

      {/* Inline Create/Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-300 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {editing ? 'Editar presupuesto' : 'Configurar nuevo presupuesto'}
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
              <label htmlFor="bgt-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
                Categoría o alcance
              </label>
              <select
                id="bgt-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="global">Presupuesto Global Mensual</option>
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bgt-limit" className="block text-xs font-medium text-slate-700 mb-1.5">
                Límite ({symbol})
              </label>
              <input
                id="bgt-limit"
                type="number"
                step="0.01"
                min="1"
                required
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
                placeholder="Ej. 1200.00"
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="bgt-freq" className="block text-xs font-medium text-slate-700 mb-1.5">
                Vigencia
              </label>
              <select
                id="bgt-freq"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
              >
                <option value="monthly">Todos los meses (recurrente)</option>
                <option value={referenceMonth}>Solo {formatMonthLabel(referenceMonth)}</option>
              </select>
            </div>

            <div>
              <label htmlFor="bgt-alert" className="block text-xs font-medium text-slate-700 mb-1.5">
                Alerta al alcanzar (%)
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
              placeholder="Ej. Incluye mercado semanal y salidas de fin de semana"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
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
              {saving ? 'Guardando...' : editing ? 'Actualizar' : 'Guardar presupuesto'}
            </button>
          </div>
        </form>
      )}

      {/* Budgets List */}
      {budgetStats.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900">No tienes presupuestos configurados</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Crea un presupuesto global o por categoría (ej. Alimentación, Entretenimiento, Transporte) para controlar tu ritmo de gasto durante el mes.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Crear primer presupuesto
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {budgetStats.map((b) => {
            const clampedPct = Math.min(100, b.pct);
            const barColor =
              b.pct >= 100
                ? 'bg-rose-600'
                : b.pct >= b.alertThreshold
                ? 'bg-amber-500'
                : 'bg-emerald-600';
            const statusTextColor =
              b.pct >= 100
                ? 'text-rose-700'
                : b.pct >= b.alertThreshold
                ? 'text-amber-700'
                : 'text-emerald-700';

            return (
              <div
                key={b.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-semibold text-slate-900 truncate">
                      {b.categoryName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatMonthLabel(b.month)} · Alerta al {b.alertThreshold}%
                    </p>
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
                          aria-label="Editar presupuesto"
                          className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(b.id)}
                          aria-label="Eliminar presupuesto"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between font-mono-num">
                    <span className="text-lg font-semibold text-slate-900">
                      {formatMoney(b.spent, currency, hideAmounts)}
                      <span className="text-xs font-normal text-slate-400">
                        {' '}
                        / {formatMoney(b.limitAmount, currency, hideAmounts)}
                      </span>
                    </span>
                    <span className={`text-xs font-semibold ${statusTextColor}`}>
                      {b.status} ({b.pct.toFixed(0)}%)
                    </span>
                  </div>

                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${clampedPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 font-mono-num">
                    <span>
                      {b.remaining >= 0
                        ? `Disponible: ${formatMoney(b.remaining, currency, hideAmounts)}`
                        : `Excedido en: ${formatMoney(Math.abs(b.remaining), currency, hideAmounts)}`}
                    </span>
                    {b.remaining > 0 && (
                      <span>{formatMoney(b.dailySafe, currency, hideAmounts)} / día</span>
                    )}
                  </div>
                </div>

                {b.notes && (
                  <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
                    {b.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
