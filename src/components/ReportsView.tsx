import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileText } from 'lucide-react';
import {
  Budget,
  CategoryItem,
  CurrencyCode,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Transaction,
  formatDisplayDate,
  formatMoney,
  getCurrentMonthISO,
  getTodayISO,
} from '../types/finance';
import { exportReportToExcel, exportReportToPDF } from '../lib/exportReports';

interface ReportsViewProps {
  transactions: Transaction[];
  budgets: Budget[];
  categories: CategoryItem[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  userName: string;
}

export function ReportsView({
  transactions,
  budgets,
  categories,
  currency,
  hideAmounts,
  userName,
}: ReportsViewProps) {
  const defaultMonth = getCurrentMonthISO();
  const [dateFrom, setDateFrom] = useState(`${defaultMonth}-01`);
  const [dateTo, setDateTo] = useState(getTodayISO());
  const [includeAllDates, setIncludeAllDates] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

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

  const summary = useMemo(() => {
    const income = reportTransactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const expense = reportTransactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    return {
      income,
      expense,
      net: income - expense,
      savingsRate: income > 0 ? ((income - expense) / income) * 100 : 0,
    };
  }, [reportTransactions]);

  const periodLabel = includeAllDates
    ? 'Histórico completo'
    : `${formatDisplayDate(dateFrom)} a ${formatDisplayDate(dateTo)}`;

  const handleExportExcel = () => {
    exportReportToExcel({
      transactions: reportTransactions,
      budgets,
      periodLabel,
      currency,
      userName,
    });
    setExportFeedback('Reporte Excel (.xlsx) descargado con hojas de Resumen, Movimientos, Medios de Pago y Presupuestos.');
  };

  const handleExportPDF = () => {
    exportReportToPDF({
      transactions: reportTransactions,
      budgets,
      periodLabel,
      currency,
      userName,
    });
    setExportFeedback('Reporte PDF (.pdf) generado y descargado correctamente.');
  };

  return (
    <div className="space-y-6">
      {/* Configuration Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Exportar reportes financieros
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Configura el rango y los filtros antes de descargar tu informe en PDF o Excel (.xlsx).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={reportTransactions.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar a Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={reportTransactions.length === 0}
              onClick={handleExportPDF}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              Exportar a PDF (.pdf)
            </button>
          </div>
        </div>

        {exportFeedback && (
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{exportFeedback}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-3 border-t border-slate-100">
          <div>
            <label htmlFor="rep-from" className="block text-xs font-medium text-slate-700 mb-1.5">
              Desde
            </label>
            <input
              id="rep-from"
              type="date"
              disabled={includeAllDates}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div>
            <label htmlFor="rep-to" className="block text-xs font-medium text-slate-700 mb-1.5">
              Hasta
            </label>
            <input
              id="rep-to"
              type="date"
              disabled={includeAllDates}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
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

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeAllDates}
            onChange={(e) => setIncludeAllDates(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-slate-900"
          />
          <span>Incluir todo el histórico de movimientos sin restricción de fechas</span>
        </label>
      </div>

      {/* Live Preview Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Registros en el reporte</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {reportTransactions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">{periodLabel}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Ingresos incluidos</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-emerald-700">
            {formatMoney(summary.income, currency, hideAmounts)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Gastos incluidos</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-rose-700">
            {formatMoney(summary.expense, currency, hideAmounts)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Balance del reporte</p>
          <p className="mt-2 text-2xl font-mono-num font-semibold text-slate-900">
            {formatMoney(summary.net, currency, hideAmounts)}
          </p>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Vista previa de movimientos a exportar
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              El archivo Excel incluye además hojas separadas de Resumen, Medios de Pago y Presupuestos.
            </p>
          </div>
        </div>

        {reportTransactions.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No hay movimientos en el rango seleccionado. Amplía las fechas o marca «Incluir todo el histórico».
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Fecha</th>
                  <th className="py-2.5 px-4">Tipo</th>
                  <th className="py-2.5 px-4">Gasto / Ingreso en</th>
                  <th className="py-2.5 px-4">Categoría</th>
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
                    <td className="py-2.5 px-4 text-slate-600">{tx.categoryName}</td>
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
