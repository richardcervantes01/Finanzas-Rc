import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  Check,
  Download,
  Edit3,
  Landmark,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import type { TransactionInput } from '../lib/financeService';
import {
  CurrencyCode,
  LIMITS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Period,
  Transaction,
  formatDisplayDate,
  formatMoney,
  getCurrencySymbol,
  getTodayISO,
  isSavingsTransaction,
} from '../types/finance';

interface SavingsViewProps {
  userScopeKey: string;
  activePeriod: Period | null;
  periodTransactions: Transaction[];
  allTransactions: Transaction[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  onSaveTransaction: (input: TransactionInput, editingId?: string) => Promise<void>;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => Promise<void>;
  onExportExcel: (savingsList: Transaction[]) => void;
}

const SAVINGS_SUGGESTIONS = [
  'Fondo de emergencia',
  'Ahorro mensual',
  'Meta personal',
  'Viaje',
  'Inversión',
];

function getDefaultDateForPeriod(activePeriod: Period | null): string {
  const today = getTodayISO();
  if (!activePeriod) return today;
  if (today >= activePeriod.startDate && today <= activePeriod.endDate) {
    return today;
  }
  return activePeriod.endDate < today ? activePeriod.endDate : activePeriod.startDate;
}

export function SavingsView({
  userScopeKey,
  activePeriod,
  periodTransactions,
  allTransactions,
  currency,
  hideAmounts,
  onSaveTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onExportExcel,
}: SavingsViewProps) {
  const goalStorageKey = `caudal_savings_goal_${userScopeKey || 'default'}`;

  const [amount, setAmount] = useState('');
  const [concept, setConcept] = useState('Ahorro mensual');
  const [date, setDate] = useState(() => getDefaultDateForPeriod(activePeriod));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('yape');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [scope, setScope] = useState<'period' | 'all'>('period');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [savingsGoal, setSavingsGoal] = useState<number>(0);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState('');

  useEffect(() => {
    setDate(getDefaultDateForPeriod(activePeriod));
  }, [activePeriod]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(goalStorageKey);
      const parsed = raw ? parseFloat(raw) : 0;
      setSavingsGoal(Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
    } catch {
      setSavingsGoal(0);
    }
  }, [goalStorageKey]);

  const periodSavings = useMemo(
    () => periodTransactions.filter(isSavingsTransaction),
    [periodTransactions]
  );

  const allSavings = useMemo(
    () => allTransactions.filter(isSavingsTransaction),
    [allTransactions]
  );

  const periodTotalSaved = useMemo(
    () => Number(periodSavings.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2)),
    [periodSavings]
  );

  const allTimeTotalSaved = useMemo(
    () => Number(allSavings.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2)),
    [allSavings]
  );

  const periodTotalIncome = useMemo(
    () =>
      Number(
        periodTransactions
          .filter((tx) => tx.type === 'income')
          .reduce((sum, tx) => sum + tx.amount, 0)
          .toFixed(2)
      ),
    [periodTransactions]
  );

  const periodSavingsRate =
    periodTotalIncome > 0 ? (periodTotalSaved / periodTotalIncome) * 100 : 0;

  const displayedSavings = scope === 'period' ? periodSavings : allSavings;

  // Build chronological rows with running cumulative total, displayed newest-first
  const ledgerRows = useMemo(() => {
    const asc = [...displayedSavings].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    const withRunning = asc.map((tx) => {
      running = Number((running + tx.amount).toFixed(2));
      return { tx, cumulative: running };
    });
    return withRunning.reverse();
  }, [displayedSavings]);

  const goalProgressPct =
    savingsGoal > 0 ? Math.min(100, (allTimeTotalSaved / savingsGoal) * 100) : 0;
  const goalRemaining = Math.max(0, Number((savingsGoal - allTimeTotalSaved).toFixed(2)));

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(goalDraft);
    const nextGoal = Number.isFinite(parsed) && parsed > 0 ? Number(parsed.toFixed(2)) : 0;
    setSavingsGoal(nextGoal);
    setEditingGoal(false);
    try {
      if (nextGoal > 0) {
        window.localStorage.setItem(goalStorageKey, String(nextGoal));
      } else {
        window.localStorage.removeItem(goalStorageKey);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleAddSaving = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > LIMITS.AMOUNT_MAX) {
      setFormError('Ingresa un monto de ahorro mayor a 0.');
      return;
    }

    const cleanConcept = concept.trim().slice(0, LIMITS.CONCEPT_MAX) || 'Ahorro';
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTodayISO();

    setSaving(true);
    try {
      await onSaveTransaction({
        periodId: activePeriod?.id || '',
        budgetId: '',
        budgetName: '',
        type: 'expense',
        date: cleanDate,
        amount: Number(parsedAmount.toFixed(2)),
        concept: cleanConcept,
        categoryId: 'cat_ahorro',
        categoryName: 'Ahorro',
        paymentMethod,
        tags: ['Ahorro'],
        notes: notes.trim().slice(0, LIMITS.NOTES_MAX),
        referenceCode: '',
        status: 'confirmed',
        isRecurring: false,
        receiptPhoto: '',
      });
      setAmount('');
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar el ahorro.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (txId: string) => {
    setDeletingId(txId);
    try {
      await onDeleteTransaction(txId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const symbol = getCurrencySymbol(currency);

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">
            Ahorro del período {activePeriod ? `· ${activePeriod.name}` : ''}
          </p>
          <p className="font-mono-num tabular-nums text-2xl font-bold text-slate-900">
            {formatMoney(periodTotalSaved, currency, hideAmounts)}
          </p>
          <p className="text-xs text-slate-500">
            {periodSavings.length === 1
              ? '1 aporte registrado como salida'
              : `${periodSavings.length} aportes registrados como salida`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Ahorro acumulado histórico</p>
          <p className="font-mono-num tabular-nums text-2xl font-bold text-emerald-700">
            {formatMoney(allTimeTotalSaved, currency, hideAmounts)}
          </p>
          <p className="text-xs text-slate-500">
            {allSavings.length === 1
              ? '1 depósito en total'
              : `${allSavings.length} depósitos en total`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Porcentaje ahorrado del período</p>
          <p className="font-mono-num tabular-nums text-2xl font-bold text-slate-900">
            {hideAmounts
              ? '•••%'
              : periodTotalIncome > 0
              ? `${periodSavingsRate.toFixed(1)}%`
              : '—'}
          </p>
          <p className="text-xs text-slate-500">
            {periodTotalIncome > 0
              ? `Sobre ingresos de ${formatMoney(periodTotalIncome, currency, hideAmounts)}`
              : 'Registra ingresos en el período para ver el porcentaje'}
          </p>
        </div>
      </div>

      {/* Main 2-Column Split: Quick Deposit Form + Optional Goal & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Quick Add Saving Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Registrar ahorro
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Cada ahorro ingresado se registra automáticamente como{' '}
              <span className="font-semibold text-rose-700">salida (egreso)</span> en tu
              balance disponible y aparece en Movimientos bajo la categoría Ahorro.
            </p>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {formError}
            </div>
          )}

          <form onSubmit={handleAddSaving} className="space-y-4">
            <div>
              <label
                htmlFor="saving-amount"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Monto a ahorrar ({symbol})
              </label>
              <input
                id="saving-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 text-base font-mono-num tabular-nums border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="saving-concept"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Destino o concepto
              </label>
              <input
                id="saving-concept"
                type="text"
                required
                maxLength={LIMITS.CONCEPT_MAX}
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                placeholder="Ej. Fondo de emergencia"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {SAVINGS_SUGGESTIONS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setConcept(label)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      concept === label
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="saving-date"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Fecha
                </label>
                <input
                  id="saving-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="saving-method"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Medio de salida
                </label>
                <select
                  id="saving-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm.id} value={pm.id}>
                      {pm.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="saving-notes"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Nota opcional
              </label>
              <input
                id="saving-notes"
                type="text"
                maxLength={LIMITS.NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Cuenta de ahorros BCP o alcancía"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Registrando ahorro...' : 'Agregar ahorro (sale como salida)'}
            </button>
          </form>
        </section>

        {/* Right: Goal + Savings Ledger */}
        <div className="lg:col-span-7 space-y-6">
          {/* Optional Savings Goal Progress */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-700 shrink-0" />
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Meta de ahorro acumulado
                </h3>
              </div>
              {!editingGoal && (
                <button
                  type="button"
                  onClick={() => {
                    setGoalDraft(savingsGoal > 0 ? String(savingsGoal) : '');
                    setEditingGoal(true);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {savingsGoal > 0 ? 'Editar meta' : 'Definir meta'}
                </button>
              )}
            </div>

            {editingGoal ? (
              <form onSubmit={handleSaveGoal} className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  placeholder={`Monto objetivo en ${symbol} (0 para quitar)`}
                  className="flex-1 min-w-[180px] px-3.5 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => setEditingGoal(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              </form>
            ) : savingsGoal > 0 ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-mono-num tabular-nums font-semibold text-slate-900">
                    {formatMoney(allTimeTotalSaved, currency, hideAmounts)} de{' '}
                    {formatMoney(savingsGoal, currency, hideAmounts)}
                  </span>
                  <span className="font-mono-num tabular-nums font-semibold text-emerald-700">
                    {hideAmounts ? '••%' : `${goalProgressPct.toFixed(1)}%`}
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{ width: `${goalProgressPct}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500">
                  {goalRemaining > 0
                    ? `Te faltan ${formatMoney(goalRemaining, currency, hideAmounts)} para alcanzar tu meta.`
                    : 'Meta alcanzada. Excelente constancia.'}
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Define una meta opcional para seguir tu avance sobre el ahorro acumulado total.
              </p>
            )}
          </section>

          {/* Savings History Ledger */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Historial de ahorros
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {ledgerRows.length === 1
                    ? '1 movimiento registrado como salida'
                    : `${ledgerRows.length} movimientos registrados como salida`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setScope('period')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      scope === 'period'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Período activo
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      scope === 'all'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todo el histórico
                  </button>
                </div>

                {displayedSavings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onExportExcel(displayedSavings)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Excel
                  </button>
                )}
              </div>
            </div>

            {ledgerRows.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Landmark className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  Aún no hay ahorros registrados{' '}
                  {scope === 'period' ? 'en este período' : ''}.
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Usa el formulario de la izquierda para agregar tu primer depósito. Se
                  descontará automáticamente como salida en tus movimientos.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                        <th className="py-3 px-4">Fecha</th>
                        <th className="py-3 px-4">Concepto</th>
                        <th className="py-3 px-4 text-right">Salida (ahorro)</th>
                        <th className="py-3 px-4 text-right">Acumulado</th>
                        <th className="py-3 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {ledgerRows.map(({ tx, cumulative }) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4 text-xs font-mono-num text-slate-600 whitespace-nowrap">
                            {formatDisplayDate(tx.date)}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{tx.concept}</p>
                            <p className="text-xs text-slate-500">
                              {PAYMENT_METHOD_LABELS[tx.paymentMethod] || tx.paymentMethod}
                              {tx.notes ? ` · ${tx.notes}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span className="inline-flex items-center justify-end gap-1 font-mono-num tabular-nums font-semibold text-rose-700">
                              <ArrowDownRight className="w-3.5 h-3.5" />
                              -{formatMoney(tx.amount, currency, hideAmounts)}
                            </span>
                            <p className="text-xs text-slate-400">Salida</p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                            {formatMoney(cumulative, currency, hideAmounts)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === tx.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={deletingId === tx.id}
                                  onClick={() => handleConfirmDelete(tx.id)}
                                  className="px-2.5 py-1 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer disabled:opacity-50"
                                >
                                  {deletingId === tx.id ? '...' : 'Confirmar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onEditTransaction(tx)}
                                  aria-label={`Editar ${tx.concept}`}
                                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tx.id)}
                                  aria-label={`Eliminar ${tx.concept}`}
                                  className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked List */}
                <div className="sm:hidden divide-y divide-slate-100">
                  {ledgerRows.map(({ tx, cumulative }) => (
                    <div key={tx.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{tx.concept}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {formatDisplayDate(tx.date)} ·{' '}
                            {PAYMENT_METHOD_LABELS[tx.paymentMethod] || tx.paymentMethod}
                          </p>
                          {tx.notes && (
                            <p className="text-xs text-slate-500 mt-0.5">{tx.notes}</p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono-num tabular-nums font-bold text-rose-700">
                            -{formatMoney(tx.amount, currency, hideAmounts)}
                          </p>
                          <p className="text-xs text-slate-500">Salida</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-xs text-slate-600">
                          Acumulado:{' '}
                          <strong className="font-mono-num tabular-nums text-emerald-700">
                            {formatMoney(cumulative, currency, hideAmounts)}
                          </strong>
                        </span>

                        {confirmDeleteId === tx.id ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingId === tx.id}
                              onClick={() => handleConfirmDelete(tx.id)}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-rose-600 rounded-lg cursor-pointer"
                            >
                              Eliminar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 text-xs text-slate-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="px-2.5 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 cursor-pointer"
                            >
                              Eliminar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
