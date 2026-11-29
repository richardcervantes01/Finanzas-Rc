import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Plus,
} from 'lucide-react';
import {
  ACCENT_COLORS,
  Budget,
  CurrencyCode,
  PAYMENT_METHOD_LABELS,
  Period,
  Transaction,
  computeBudgetBalances,
  formatDisplayDate,
  formatMoney,
  formatPeriodRange,
  getDaysInPeriod,
} from '../types/finance';

interface BudgetBalancesViewProps {
  activePeriod: Period | null;
  budgets: Budget[];
  transactions: Transaction[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  onAddExpenseForBudget: (budgetId?: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onNavigateBudgets: () => void;
  onExportExcel: () => void;
}

export function BudgetBalancesView({
  activePeriod,
  budgets,
  transactions,
  currency,
  hideAmounts,
  onAddExpenseForBudget,
  onEditTransaction,
  onNavigateBudgets,
  onExportExcel,
}: BudgetBalancesViewProps) {
  const [selectedBudgetId, setSelectedBudgetId] = useState<string>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const summaries = useMemo(
    () => computeBudgetBalances(budgets, transactions),
    [budgets, transactions]
  );

  // Expenses in the period that didn't match any budget tag
  const unbudgetedExpenses = useMemo(() => {
    const matchedIds = new Set<string>();
    summaries.forEach((s) => s.entries.forEach((e) => matchedIds.add(e.transaction.id)));
    return transactions
      .filter((t) => t.type === 'expense' && !matchedIds.has(t.id))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [summaries, transactions]);

  const totals = useMemo(() => {
    const initial = summaries.reduce((s, b) => s + b.initialAmount, 0);
    const spent = summaries.reduce((s, b) => s + b.totalSpent, 0);
    const remaining = Number((initial - spent).toFixed(2));
    const pct = initial > 0 ? (spent / initial) * 100 : 0;
    const unbudgetedTotal = unbudgetedExpenses.reduce((s, t) => s + t.amount, 0);
    return { initial, spent, remaining, pct, unbudgetedTotal };
  }, [summaries, unbudgetedExpenses]);

  const visibleSummaries = useMemo(() => {
    if (selectedBudgetId === 'all') return summaries;
    return summaries.filter((s) => s.budget.id === selectedBudgetId);
  }, [summaries, selectedBudgetId]);

  const isExpanded = (id: string) => {
    if (selectedBudgetId !== 'all') return true;
    return expandedIds[id] ?? true;
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const getColorHex = (colorId: string) =>
    ACCENT_COLORS.find((c) => c.id === colorId)?.hex || '#059669';

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Control de saldos y rebajas por presupuesto
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {activePeriod
              ? `${activePeriod.name} · ${formatPeriodRange(activePeriod.startDate, activePeriod.endDate)} (${getDaysInPeriod(activePeriod.startDate, activePeriod.endDate)} días)`
              : 'Todos los períodos'}
            {' · '}Cada gasto registrado descuenta automáticamente del monto inicial de su etiqueta.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Excel con saldos
          </button>
          <button
            type="button"
            onClick={() => onAddExpenseForBudget(selectedBudgetId !== 'all' ? selectedBudgetId : undefined)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Registrar descuento
          </button>
        </div>
      </div>

      {/* 4-Column Balance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Presupuesto inicial del período</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {formatMoney(totals.initial, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summaries.length} {summaries.length === 1 ? 'etiqueta activa' : 'etiquetas activas'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total rebajado / gastado</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-rose-700">
            -{formatMoney(totals.spent, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summaries.reduce((s, b) => s + b.entries.length, 0)} descuentos aplicados
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Saldo disponible total</p>
          <p
            className={`mt-2 text-2xl font-mono-num font-semibold ${
              totals.remaining >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(totals.remaining, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {totals.remaining >= 0 ? 'Disponible para gastar' : 'Presupuesto excedido'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Avance del presupuesto</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {hideAmounts ? '•••%' : `${totals.pct.toFixed(1)}%`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {totals.unbudgetedTotal > 0
              ? `${formatMoney(totals.unbudgetedTotal, currency, hideAmounts)} sin etiqueta`
              : 'Todos los gastos asignados'}
          </p>
        </div>
      </div>

      {summaries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            Aún no hay etiquetas de presupuesto en este período
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Crea tus etiquetas de presupuesto (por ejemplo: Alimentación, Alquiler, Servicios, Transporte) con un monto inicial para llevar el control ordenado de cada rebaja.
          </p>
          <button
            type="button"
            onClick={onNavigateBudgets}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            Ir a Etiquetas de Presupuesto
          </button>
        </div>
      ) : (
        <>
          {/* Ordered Summary Table of All Budget Tags */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Resumen ordenado por etiqueta de presupuesto
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saldo inicial, monto rebajado y saldo restante actual en el período
                </p>
              </div>
              <select
                aria-label="Filtrar detalle por etiqueta"
                value={selectedBudgetId}
                onChange={(e) => setSelectedBudgetId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="all">Ver todas las etiquetas ({summaries.length})</option>
                {summaries.map((s) => (
                  <option key={s.budget.id} value={s.budget.id}>
                    {s.budget.categoryName}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Etiqueta de presupuesto</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Monto inicial</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Descontado</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Saldo restante</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">% Usado</th>
                    <th className="py-3 px-4 whitespace-nowrap">Estado</th>
                    <th className="py-3 px-6 text-right whitespace-nowrap">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {summaries.map((s) => {
                    const statusColor =
                      s.status === 'Excedido'
                        ? 'text-rose-700'
                        : s.status === 'Cerca del límite'
                        ? 'text-amber-700'
                        : 'text-emerald-700';
                    return (
                      <tr key={s.budget.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-6">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: getColorHex(s.budget.color) }}
                            />
                            <div>
                              <p className="font-medium text-slate-900">{s.budget.categoryName}</p>
                              <p className="text-[11px] text-slate-400">
                                {s.entries.length} {s.entries.length === 1 ? 'descuento' : 'descuentos'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                          {formatMoney(s.initialAmount, currency, hideAmounts)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-rose-700 whitespace-nowrap">
                          -{formatMoney(s.totalSpent, currency, hideAmounts)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                            s.remainingAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatMoney(s.remainingAmount, currency, hideAmounts)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600 whitespace-nowrap">
                          {s.percentUsed.toFixed(0)}%
                        </td>
                        <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                          {s.status}
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onAddExpenseForBudget(s.budget.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Descontar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {/* Total Row */}
                  <tr className="bg-slate-50 font-semibold border-t border-slate-200">
                    <td className="py-3 px-6 text-xs uppercase tracking-wide text-slate-700">
                      Total general del período
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-900 whitespace-nowrap">
                      {formatMoney(totals.initial, currency, hideAmounts)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-rose-700 whitespace-nowrap">
                      -{formatMoney(totals.spent, currency, hideAmounts)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num whitespace-nowrap ${
                        totals.remaining >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(totals.remaining, currency, hideAmounts)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-700 whitespace-nowrap">
                      {totals.pct.toFixed(0)}%
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600" colSpan={2}>
                      {totals.remaining >= 0 ? 'Saldo positivo' : 'Sobregiro'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Detailed Chronological Running-Balance Kardex per Budget Tag */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Detalle cronológico de rebajas (movimiento a movimiento)
              </h3>
              <span className="text-xs text-slate-500">
                Ordenado del saldo inicial hacia cada descuento
              </span>
            </div>

            {visibleSummaries.map((s) => {
              const open = isExpanded(s.budget.id);
              const hex = getColorHex(s.budget.color);

              return (
                <div
                  key={s.budget.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(s.budget.id)}
                    className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {open ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="font-display text-sm font-semibold text-slate-900 truncate">
                        {s.budget.categoryName}
                      </span>
                      <span className="text-xs text-slate-400">
                        · {s.entries.length} {s.entries.length === 1 ? 'rebaja' : 'rebajas'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
                      <span className="text-slate-500">
                        Inicial:{' '}
                        <strong className="text-slate-900">
                          {formatMoney(s.initialAmount, currency, hideAmounts)}
                        </strong>
                      </span>
                      <span className="text-slate-500">
                        Rebajado:{' '}
                        <strong className="text-rose-700">
                          -{formatMoney(s.totalSpent, currency, hideAmounts)}
                        </strong>
                      </span>
                      <span className="text-slate-500">
                        Restante:{' '}
                        <strong
                          className={
                            s.remainingAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }
                        >
                          {formatMoney(s.remainingAmount, currency, hideAmounts)}
                        </strong>
                      </span>
                    </div>
                  </button>

                  {open && (
                    <div className="overflow-x-auto border-t border-slate-200">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-100 bg-white text-[11px] font-medium text-slate-500">
                            <th className="py-2.5 px-5 whitespace-nowrap">Fecha</th>
                            <th className="py-2.5 px-4">Concepto / Gasto en</th>
                            <th className="py-2.5 px-4 whitespace-nowrap">Medio de pago</th>
                            <th className="py-2.5 px-4 text-right whitespace-nowrap">Saldo anterior</th>
                            <th className="py-2.5 px-4 text-right whitespace-nowrap">Descontado</th>
                            <th className="py-2.5 px-5 text-right whitespace-nowrap">Saldo restante</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {/* Initial Balance Row */}
                          <tr className="bg-slate-50/40">
                            <td className="py-2.5 px-5 font-mono-num text-slate-500 whitespace-nowrap">
                              {activePeriod ? formatDisplayDate(activePeriod.startDate) : 'Inicio'}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-700" colSpan={2}>
                              Saldo inicial asignado al presupuesto «{s.budget.categoryName}»
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-num text-slate-400">
                              —
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-num text-slate-400">
                              —
                            </td>
                            <td className="py-2.5 px-5 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                              {formatMoney(s.initialAmount, currency, hideAmounts)}
                            </td>
                          </tr>

                          {s.entries.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-6 px-5 text-center text-slate-400">
                                Sin descuentos aún en este período. El monto inicial sigue intacto.
                              </td>
                            </tr>
                          ) : (
                            s.entries.map((entry) => (
                              <tr
                                key={entry.transaction.id}
                                onClick={() => onEditTransaction(entry.transaction)}
                                className="hover:bg-slate-50 transition-colors cursor-pointer"
                              >
                                <td className="py-2.5 px-5 font-mono-num text-slate-600 whitespace-nowrap">
                                  {formatDisplayDate(entry.transaction.date)}
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="font-medium text-slate-900">
                                    {entry.transaction.concept}
                                  </div>
                                  {entry.transaction.notes && (
                                    <div className="text-[11px] text-slate-500 truncate max-w-sm">
                                      {entry.transaction.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                                  {PAYMENT_METHOD_LABELS[entry.transaction.paymentMethod]}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono-num text-slate-500 whitespace-nowrap">
                                  {formatMoney(entry.balanceBefore, currency, hideAmounts)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono-num font-medium text-rose-700 whitespace-nowrap">
                                  -{formatMoney(entry.deducted, currency, hideAmounts)}
                                </td>
                                <td
                                  className={`py-2.5 px-5 text-right font-mono-num font-semibold whitespace-nowrap ${
                                    entry.balanceAfter >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {formatMoney(entry.balanceAfter, currency, hideAmounts)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unbudgeted Expenses Section */}
          {unbudgetedExpenses.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Gastos del período sin etiqueta de presupuesto ({unbudgetedExpenses.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Edita cualquiera de estos gastos para vincularlo a una etiqueta y descontarlo de su saldo.
                  </p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-slate-900">
                  {formatMoney(totals.unbudgetedTotal, currency, hideAmounts)}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {unbudgetedExpenses.map((tx) => (
                  <div
                    key={tx.id}
                    className="px-6 py-3 flex items-center justify-between gap-4 text-xs hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{tx.concept}</p>
                      <p className="text-slate-500 mt-0.5">
                        {formatDisplayDate(tx.date)} · {tx.categoryName} ·{' '}
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-num font-semibold text-slate-900">
                        -{formatMoney(tx.amount, currency, hideAmounts)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Asignar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
