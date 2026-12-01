import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight, Download, Plus, Sparkles } from 'lucide-react';
import {
  Budget,
  CurrencyCode,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  Period,
  Transaction,
  computeBudgetBalances,
  formatDisplayDate,
  formatMoney,
  getDaysInPeriod,
} from '../types/finance';

interface DashboardViewProps {
  transactions: Transaction[];
  allTransactionsCount: number;
  budgets: Budget[];
  activePeriod: Period | null;
  currency: CurrencyCode;
  hideAmounts: boolean;
  periodLabel: string;
  loading: boolean;
  onAddTransaction: (type?: 'expense' | 'income') => void;
  onEditTransaction: (tx: Transaction) => void;
  onNavigate: (
    tab: 'dashboard' | 'transactions' | 'budgets' | 'balances' | 'savings' | 'tags' | 'reports'
  ) => void;
  onSeedSample: () => Promise<void>;
  seeding: boolean;
  onQuickExportExcel: () => void;
  onQuickExportPDF: () => void;
}

const CHART_COLORS = [
  '#0f172a',
  '#059669',
  '#0284c7',
  '#d97706',
  '#e11d48',
  '#4f46e5',
  '#0d9488',
  '#64748b',
];

export function DashboardView({
  transactions,
  allTransactionsCount,
  budgets,
  activePeriod,
  currency,
  hideAmounts,
  periodLabel,
  loading,
  onAddTransaction,
  onEditTransaction,
  onNavigate,
  onSeedSample,
  seeding,
  onQuickExportExcel,
  onQuickExportPDF,
}: DashboardViewProps) {
  const metrics = useMemo(() => {
    const incomeTxs = transactions.filter((t) => t.type === 'income');
    const expenseTxs = transactions.filter((t) => t.type === 'expense');
    const totalIncome = incomeTxs.reduce((s, t) => s + t.amount, 0);
    const totalExpense = expenseTxs.reduce((s, t) => s + t.amount, 0);
    const netBalance = totalIncome - totalExpense;
    const savingsRate = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;
    const avgExpense = expenseTxs.length > 0 ? totalExpense / expenseTxs.length : 0;
    const pendingCount = transactions.filter((t) => t.status === 'pending').length;

    return {
      totalIncome,
      totalExpense,
      netBalance,
      savingsRate,
      avgExpense,
      incomeCount: incomeTxs.length,
      expenseCount: expenseTxs.length,
      pendingCount,
    };
  }, [transactions]);

  // Cashflow bar chart grouped by day (if period <= 62 days) or month
  const cashflowSeries = useMemo(() => {
    const map = new Map<string, { label: string; ingresos: number; gastos: number }>();
    const groupByDay = activePeriod
      ? getDaysInPeriod(activePeriod.startDate, activePeriod.endDate) <= 62
      : false;

    for (const tx of transactions) {
      const key = groupByDay ? tx.date : tx.date.slice(0, 7);
      const label = groupByDay ? formatDisplayDate(tx.date).slice(0, 6) : key;
      const entry = map.get(key) || { label, ingresos: 0, gastos: 0 };
      if (tx.type === 'income') entry.ingresos += tx.amount;
      else entry.gastos += tx.amount;
      map.set(key, entry);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({
        ...v,
        ingresos: Number(v.ingresos.toFixed(2)),
        gastos: Number(v.gastos.toFixed(2)),
      }));
  }, [transactions, activePeriod]);

  // Category expense breakdown
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    const expenses = transactions.filter((t) => t.type === 'expense');
    for (const tx of expenses) {
      const cur = map.get(tx.categoryName) || { name: tx.categoryName, total: 0, count: 0 };
      cur.total += tx.amount;
      cur.count += 1;
      map.set(tx.categoryName, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .map((item, idx) => ({
        ...item,
        share: metrics.totalExpense > 0 ? (item.total / metrics.totalExpense) * 100 : 0,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [transactions, metrics.totalExpense]);

  // Payment method breakdown
  const paymentBreakdown = useMemo(() => {
    return PAYMENT_METHODS.map((pm) => {
      const list = transactions.filter((t) => t.paymentMethod === pm.id);
      const expense = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      const income = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      return {
        id: pm.id,
        label: pm.label,
        count: list.length,
        expense,
        income,
        share: metrics.totalExpense > 0 ? (expense / metrics.totalExpense) * 100 : 0,
      };
    }).sort((a, b) => b.expense + b.income - (a.expense + a.income));
  }, [transactions, metrics.totalExpense]);

  // Active budget-tag balances for the selected period
  const activeBudgets = useMemo(
    () => computeBudgetBalances(budgets, transactions),
    [budgets, transactions]
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  // True empty state when the user has 0 transactions in their account
  if (allTransactionsCount === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto my-8">
        <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
          Tu libro financiero está listo
        </h2>
        <p className="text-sm text-slate-600 mt-2.5 max-w-lg mx-auto leading-relaxed">
          Registra tu primer gasto o ingreso con Yape, Plin, SIP, efectivo o tarjeta para activar tus indicadores, gráficos, control de presupuesto y exportación en PDF o Excel.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onAddTransaction('expense')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Registrar primer movimiento
          </button>
          <button
            type="button"
            onClick={onSeedSample}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-emerald-600" />
            {seeding ? 'Cargando ejemplo...' : 'Cargar datos de ejemplo'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Balance neto</span>
            <span
              className={`font-medium ${
                metrics.netBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {metrics.netBalance >= 0 ? 'Superávit' : 'Déficit'}
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-mono-num font-semibold text-slate-900 tracking-tight">
            {formatMoney(metrics.netBalance, currency, hideAmounts)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {periodLabel} · {transactions.length} movimientos
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total ingresos</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2.5 text-2xl font-mono-num font-semibold text-emerald-700 tracking-tight">
            {formatMoney(metrics.totalIncome, currency, hideAmounts)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {metrics.incomeCount} {metrics.incomeCount === 1 ? 'ingreso registrado' : 'ingresos registrados'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total gastos</span>
            <ArrowUpRight className="w-4 h-4 text-rose-600" />
          </div>
          <p className="mt-2.5 text-2xl font-mono-num font-semibold text-rose-700 tracking-tight">
            {formatMoney(metrics.totalExpense, currency, hideAmounts)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {metrics.expenseCount} gastos · Prom. {formatMoney(metrics.avgExpense, currency, hideAmounts)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tasa de ahorro</span>
            <span
              className={`font-medium ${
                metrics.savingsRate >= 20
                  ? 'text-emerald-700'
                  : metrics.savingsRate >= 0
                  ? 'text-amber-700'
                  : 'text-rose-700'
              }`}
            >
              {metrics.savingsRate >= 20
                ? 'Saludable'
                : metrics.savingsRate >= 0
                ? 'Moderada'
                : 'Negativa'}
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-mono-num font-semibold text-slate-900 tracking-tight">
            {hideAmounts ? '•••%' : `${metrics.savingsRate.toFixed(1)}%`}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {metrics.pendingCount > 0
              ? `${metrics.pendingCount} pendiente${metrics.pendingCount > 1 ? 's' : ''} por confirmar`
              : 'Todos los movimientos confirmados'}
          </p>
        </div>
      </div>

      {/* Charts Row: Cashflow + Categories */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Cashflow Chart */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Flujo de ingresos y gastos
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa en {periodLabel.toLowerCase()}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                Ingresos
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-800" />
                Gastos
              </span>
            </div>
          </div>

          {cashflowSeries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-slate-500">
              <p>No hay movimientos registrados en {periodLabel}.</p>
              <button
                type="button"
                onClick={() => onAddTransaction('expense')}
                className="mt-3 text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
              >
                Registrar movimiento en este periodo
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cashflowSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (hideAmounts ? '••' : `${v}`)}
                  />
                  <Tooltip
                    formatter={(value) =>
                      formatMoney(Number(value ?? 0), currency, hideAmounts)
                    }
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
                    }}
                  />
                  <Bar dataKey="ingresos" name="Ingresos" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="gastos" name="Gastos" fill="#1e293b" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Gastos por categoría
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Participación sobre el gasto total
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tags')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Gestionar
            </button>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-12">
              Sin gastos registrados en este periodo.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center flex-1">
              <div className="sm:col-span-5 h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="total"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={2}
                    >
                      {categoryBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) =>
                        formatMoney(Number(value ?? 0), currency, hideAmounts)
                      }
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="sm:col-span-7 space-y-2.5 max-h-52 overflow-y-auto pr-1">
                {categoryBreakdown.slice(0, 6).map((cat) => (
                  <div key={cat.name} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-slate-700 truncate">{cat.name}</span>
                    </div>
                    <div className="text-right font-mono-num shrink-0">
                      <span className="font-medium text-slate-900">
                        {formatMoney(cat.total, currency, hideAmounts)}
                      </span>
                      <span className="text-slate-400 ml-1.5">
                        {cat.share.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Payment Methods & Budget Progress */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Payment Methods Breakdown */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Desglose por medio de pago
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Yape, Plin, SIP, efectivo y tarjetas
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onQuickExportExcel}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={onQuickExportPDF}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {paymentBreakdown.map((pm) => (
              <div key={pm.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{pm.label}</p>
                  <p className="text-xs text-slate-500">
                    {pm.count} {pm.count === 1 ? 'movimiento' : 'movimientos'}
                    {pm.expense > 0 && ` · ${pm.share.toFixed(0)}% del gasto`}
                  </p>
                </div>
                <div className="text-right font-mono-num text-xs space-y-0.5 shrink-0">
                  <p className="text-slate-900 font-medium">
                    -{formatMoney(pm.expense, currency, hideAmounts)}
                  </p>
                  {pm.income > 0 && (
                    <p className="text-emerald-700">
                      +{formatMoney(pm.income, currency, hideAmounts)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Period Budget Tags Progress */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Saldos de etiquetas de presupuesto
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Montos iniciales y rebajas en {periodLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('balances')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap"
            >
              Ver Control de Saldos →
            </button>
          </div>

          {activeBudgets.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600">
                Aún no has definido etiquetas de presupuesto para este período.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('budgets')}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Crear etiqueta de presupuesto
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {activeBudgets.slice(0, 5).map((s) => {
                const clampedPct = Math.min(100, s.percentUsed);
                const barColor =
                  s.percentUsed >= 100
                    ? 'bg-rose-600'
                    : s.percentUsed >= s.budget.alertThreshold
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';
                const statusColor =
                  s.percentUsed >= 100
                    ? 'text-rose-700'
                    : s.percentUsed >= s.budget.alertThreshold
                    ? 'text-amber-700'
                    : 'text-emerald-700';

                return (
                  <div key={s.budget.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900 truncate">
                        {s.budget.categoryName}
                      </span>
                      <span className={`font-medium shrink-0 ${statusColor}`}>
                        {s.status} · {s.percentUsed.toFixed(0)}%
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${clampedPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-num">
                      <span>
                        Rebajado: {formatMoney(s.totalSpent, currency, hideAmounts)} de{' '}
                        {formatMoney(s.initialAmount, currency, hideAmounts)}
                      </span>
                      <span
                        className={
                          s.remainingAmount >= 0
                            ? 'text-emerald-700 font-medium'
                            : 'text-rose-700 font-medium'
                        }
                      >
                        {s.remainingAmount >= 0
                          ? `Restante: ${formatMoney(s.remainingAmount, currency, hideAmounts)}`
                          : `Excedido: ${formatMoney(Math.abs(s.remainingAmount), currency, hideAmounts)}`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Movimientos recientes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Haz clic en cualquier registro para editar sus detalles u observaciones
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap"
          >
            Ver todos ({transactions.length}) →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Fecha</th>
                <th className="py-2.5 px-4">Gasto / Ingreso en</th>
                <th className="py-2.5 px-4">Categoría y etiquetas</th>
                <th className="py-2.5 px-4">Medio de pago</th>
                <th className="py-2.5 px-6 text-right">Monto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {transactions.slice(0, 7).map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => onEditTransaction(tx)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-6 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                    {formatDisplayDate(tx.date)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{tx.concept}</div>
                    {tx.notes && (
                      <div className="text-xs text-slate-500 truncate max-w-xs mt-0.5">
                        {tx.notes}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    <span>{tx.categoryName}</span>
                    {tx.budgetName && (
                      <span className="text-emerald-700 font-medium">
                        {' '}
                        · Presupuesto: {tx.budgetName}
                      </span>
                    )}
                    {tx.tags.length > 0 && (
                      <span className="text-slate-400">
                        {' '}
                        · {tx.tags.map((t) => `#${t}`).join(' · ')}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                  </td>
                  <td
                    className={`py-3 px-6 text-right font-mono-num font-semibold whitespace-nowrap ${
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
        </div>
      </div>
    </div>
  );
}
