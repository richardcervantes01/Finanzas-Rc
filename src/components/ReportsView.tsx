import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Budget,
  CategoryItem,
  CurrencyCode,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Period,
  Transaction,
  computeBudgetBalances,
  formatDisplayDate,
  formatMoney,
  getCurrentMonthISO,
  getTodayISO,
  isBudgetInPeriod,
} from '../types/finance';
import { exportReportToExcel, exportReportToPDF } from '../lib/exportReports';

interface ReportsViewProps {
  transactions: Transaction[];
  budgets: Budget[];
  periods: Period[];
  activePeriod: Period | null;
  categories: CategoryItem[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  userName: string;
}

export function ReportsView({
  transactions,
  budgets,
  periods,
  activePeriod,
  categories,
  currency,
  hideAmounts,
  userName,
}: ReportsViewProps) {
  const defaultMonth = getCurrentMonthISO();
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>(activePeriod?.id || 'custom');
  const [dateFrom, setDateFrom] = useState(activePeriod?.startDate || `${defaultMonth}-01`);
  const [dateTo, setDateTo] = useState(activePeriod?.endDate || getTodayISO());
  const [includeAllDates, setIncludeAllDates] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [exportingType, setExportingType] = useState<'excel' | 'pdf' | null>(null);

  useEffect(() => {
    if (activePeriod) {
      setSelectedPeriodId(activePeriod.id);
      setDateFrom(activePeriod.startDate);
      setDateTo(activePeriod.endDate);
      setIncludeAllDates(false);
    }
  }, [activePeriod?.id, activePeriod?.startDate, activePeriod?.endDate]);

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) || null,
    [periods, selectedPeriodId]
  );

  const handlePeriodSelect = (nextId: string) => {
    setSelectedPeriodId(nextId);
    if (nextId === 'all') {
      setIncludeAllDates(true);
      return;
    }
    setIncludeAllDates(false);
    const p = periods.find((item) => item.id === nextId);
    if (p) {
      setDateFrom(p.startDate);
      setDateTo(p.endDate);
    }
  };

  const reportBudgets = useMemo(
    () => budgets.filter((b) => isBudgetInPeriod(b, selectedPeriod)),
    [budgets, selectedPeriod]
  );

  const reportTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (!includeAllDates) {
        if (dateFrom && t.date < dateFrom) return false;
        if (dateTo && t.date > dateTo) return false;
      }
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (paymentFilter !== 'all' && t.paymentMethod !== paymentFilter) return false;
      if (categoryFilter !== 'all' && t.categoryId !== categoryFilter) return false;
      return true;
    });
  }, [transactions, dateFrom, dateTo, includeAllDates, typeFilter, paymentFilter, categoryFilter]);

  const budgetSummaries = useMemo(
    () => computeBudgetBalances(reportBudgets, reportTransactions),
    [reportBudgets, reportTransactions]
  );

  const summary = useMemo(() => {
    const income = reportTransactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const expense = reportTransactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const budgetInitial = budgetSummaries.reduce((s, b) => s + b.initialAmount, 0);
    const budgetRemaining = budgetSummaries.reduce((s, b) => s + b.remainingAmount, 0);
    return {
      income,
      expense,
      net: income - expense,
      budgetInitial,
      budgetRemaining,
    };
  }, [reportTransactions, budgetSummaries]);

  const periodLabel = includeAllDates
    ? 'Histórico completo'
    : selectedPeriod
    ? `${selectedPeriod.name} (${formatDisplayDate(dateFrom)} a ${formatDisplayDate(dateTo)})`
    : `${formatDisplayDate(dateFrom)} a ${formatDisplayDate(dateTo)}`;

  const handleExportExcel = async () => {
    setExportingType('excel');
    setExportFeedback(null);
    try {
      await exportReportToExcel({
        transactions: reportTransactions,
        budgets: reportBudgets,
        period: selectedPeriod,
        periodLabel,
        currency,
        userName,
      });
      setExportFeedback(
        'Reporte Excel (.xlsx) descargado con 5 hojas: Resumen del Periodo, Presupuestos y Saldos, Control de Rebajas, Movimientos y Medios de Pago.'
      );
    } catch {
      setExportFeedback('No se pudo generar el archivo Excel. Intenta nuevamente.');
    } finally {
      setExportingType(null);
    }
  };

  const handleExportPDF = async () => {
    setExportingType('pdf');
    setExportFeedback(null);
    try {
      await exportReportToPDF({
        transactions: reportTransactions,
        budgets: reportBudgets,
        period: selectedPeriod,
        periodLabel,
        currency,
        userName,
      });
      setExportFeedback('Reporte PDF (.pdf) generado y descargado correctamente.');
    } catch {
      setExportFeedback('No se pudo generar el archivo PDF. Intenta nuevamente.');
    } finally {
      setExportingType(null);
    }
  };

  const canExport = reportTransactions.length > 0 || reportBudgets.length > 0;

  return (
    <div className="space-y-6">
      {/* Configuration Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Exportar reportes en Excel y PDF
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Incluye el período seleccionado, los montos iniciales y saldos restantes por etiqueta de presupuesto, el kardex de rebajas y todos los movimientos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!canExport || exportingType !== null}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {exportingType === 'excel' ? 'Generando Excel...' : 'Exportar a Excel (.xlsx)'}
            </button>
            <button
              type="button"
              disabled={!canExport || exportingType !== null}
              onClick={handleExportPDF}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              {exportingType === 'pdf' ? 'Generando PDF...' : 'Exportar a PDF (.pdf)'}
            </button>
          </div>
        </div>

        {exportFeedback && (
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{exportFeedback}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 pt-3 border-t border-slate-100">
          <div>
            <label htmlFor="rep-period" className="block text-xs font-medium text-slate-700 mb-1.5">
              Período base
            </label>
            <select
              id="rep-period"
              value={selectedPeriodId}
              onChange={(e) => handlePeriodSelect(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="custom">Rango personalizado</option>
              <option value="all">Todo el histórico</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-from" className="block text-xs font-medium text-slate-700 mb-1.5">
              Fecha inicio
            </label>
            <input
              id="rep-from"
              type="date"
              disabled={includeAllDates}
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setSelectedPeriodId('custom');
              }}
              className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor="rep-to" className="block text-xs font-medium text-slate-700 mb-1.5">
              Fecha fin
            </label>
            <input
              id="rep-to"
              type="date"
              disabled={includeAllDates}
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setSelectedPeriodId('custom');
              }}
              className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor="rep-type" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tipo
            </label>
            <select
              id="rep-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'expense' | 'income')}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Gastos e ingresos</option>
              <option value="expense">Solo gastos</option>
              <option value="income">Solo ingresos</option>
            </select>
          </div>

          <div>
            <label htmlFor="rep-pm" className="block text-xs font-medium text-slate-700 mb-1.5">
              Medio de pago
            </label>
            <select
              id="rep-pm"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todos</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm.id} value={pm.id}>
                  {pm.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
              Categoría
            </label>
            <select
              id="rep-cat"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Todas</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Live Preview Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Registros en el reporte</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {reportTransactions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">{periodLabel}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Ingresos / Gastos</p>
          <p className="mt-2 text-lg font-mono-num font-semibold text-emerald-700">
            +{formatMoney(summary.income, currency, hideAmounts)}
          </p>
          <p className="text-sm font-mono-num font-medium text-rose-700">
            -{formatMoney(summary.expense, currency, hideAmounts)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Presupuesto asignado</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {formatMoney(summary.budgetInitial, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {budgetSummaries.length} etiquetas de presupuesto
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Saldo presupuestal restante</p>
          <p
            className={`mt-2 text-2xl font-mono-num font-semibold ${
              summary.budgetRemaining >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatMoney(summary.budgetRemaining, currency, hideAmounts)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Incluido en hoja «Control de Rebajas»</p>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Vista previa de movimientos a exportar
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            El archivo Excel genera automáticamente las hojas: Resumen del Periodo, Presupuestos y Saldos, Control de Rebajas, Movimientos y Medios de Pago.
          </p>
        </div>

        {reportTransactions.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No hay movimientos en el rango seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Fecha</th>
                  <th className="py-2.5 px-4">Tipo</th>
                  <th className="py-2.5 px-4">Gasto / Ingreso en</th>
                  <th className="py-2.5 px-4">Etiqueta Presupuesto</th>
                  <th className="py-2.5 px-4">Medio</th>
                  <th className="py-2.5 px-4">Observaciones</th>
                  <th className="py-2.5 px-6 text-right">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {reportTransactions.slice(0, 15).map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-6 font-mono-num text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(tx.date)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-slate-700">
                      {tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{tx.concept}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {tx.budgetName || tx.categoryName}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 truncate max-w-xs">
                      {tx.notes || '—'}
                    </td>
                    <td
                      className={`py-2.5 px-6 text-right font-mono-num font-semibold whitespace-nowrap ${
                        tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, currency, hideAmounts)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {reportTransactions.length > 15 && (
              <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
                Mostrando los primeros 15 registros. Los {reportTransactions.length} registros completos se incluirán al exportar.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
