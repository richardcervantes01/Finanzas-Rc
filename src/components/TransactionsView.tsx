import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CategoryItem,
  CurrencyCode,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Transaction,
  TransactionStatus,
  formatDisplayDate,
  formatMoney,
  sanitizeReceiptPhoto,
} from '../types/finance';

interface TransactionsViewProps {
  transactions: Transaction[];
  categories: CategoryItem[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  initialTagFilter?: string;
  onClearInitialTag?: () => void;
  onAddTransaction: (type?: 'expense' | 'income') => void;
  onEditTransaction: (tx: Transaction) => void;
  onDuplicateTransaction: (tx: Transaction) => Promise<void>;
  onDeleteTransaction: (txId: string) => Promise<void>;
  onToggleStatus: (txId: string, nextStatus: TransactionStatus) => Promise<void>;
  onExportFilteredExcel: (filtered: Transaction[]) => void;
  onExportFilteredPDF: (filtered: Transaction[]) => void;
}

export function TransactionsView({
  transactions,
  categories,
  currency,
  hideAmounts,
  initialTagFilter = '',
  onClearInitialTag,
  onAddTransaction,
  onEditTransaction,
  onDuplicateTransaction,
  onDeleteTransaction,
  onToggleStatus,
  onExportFilteredExcel,
  onExportFilteredPDF,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>(initialTagFilter);
  const [statusFilter, setStatusFilter] = useState<'all' | TransactionStatus>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewingPhotoTx, setViewingPhotoTx] = useState<Transaction | null>(null);

  React.useEffect(() => {
    if (initialTagFilter) {
      setTagFilter(initialTagFilter);
    }
  }, [initialTagFilter]);

  const allUsedTags = useMemo(() => {
    const s = new Set<string>();
    transactions.forEach((t) => t.tags.forEach((tag) => s.add(tag)));
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'));
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (paymentFilter !== 'all' && t.paymentMethod !== paymentFilter) return false;
      if (categoryFilter !== 'all' && t.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (
        tagFilter &&
        !t.tags.some((tg) => tg.toLowerCase() === tagFilter.toLowerCase())
      ) {
        return false;
      }
      if (q) {
        const hay = [
          t.concept,
          t.categoryName,
          t.budgetName,
          t.notes,
          t.referenceCode,
          PAYMENT_METHOD_LABELS[t.paymentMethod],
          ...t.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return a.date.localeCompare(b.date);
        case 'amount_desc':
          return b.amount - a.amount;
        case 'amount_asc':
          return a.amount - b.amount;
        case 'date_desc':
        default:
          return b.date.localeCompare(a.date);
      }
    });

    return list;
  }, [transactions, search, typeFilter, paymentFilter, categoryFilter, tagFilter, statusFilter, sortBy]);

  const filteredTotals = useMemo(() => {
    const income = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return { income, expense, net: income - expense };
  }, [filtered]);

  const hasActiveFilters =
    Boolean(search) ||
    typeFilter !== 'all' ||
    paymentFilter !== 'all' ||
    categoryFilter !== 'all' ||
    Boolean(tagFilter) ||
    statusFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setPaymentFilter('all');
    setCategoryFilter('all');
    setTagFilter('');
    setStatusFilter('all');
    if (onClearInitialTag) onClearInitialTag();
  };

  const handleConfirmDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteTransaction(id);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (tx: Transaction) => {
    setBusyId(tx.id);
    try {
      await onDuplicateTransaction(tx);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Type Filter */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'expense', label: 'Gastos' },
              { id: 'income', label: 'Ingresos' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id as 'all' | 'expense' | 'income')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search input */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por concepto, observaciones, ref. o etiqueta..."
              className="w-full pl-9 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Export Filtered Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => onExportFilteredExcel(filtered)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => onExportFilteredPDF(filtered)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        {/* Secondary Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          <select
            aria-label="Filtrar por medio de pago"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="all">Todos los medios de pago</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm.id} value={pm.id}>
                {pm.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por categoría"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="all">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type === 'income' ? 'Ingreso' : 'Gasto'})
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por etiqueta"
            value={tagFilter}
            onChange={(e) => {
              setTagFilter(e.target.value);
              if (!e.target.value && onClearInitialTag) onClearInitialTag();
            }}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="">Todas las etiquetas</option>
            {allUsedTags.map((t) => (
              <option key={t} value={t}>
                #{t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TransactionStatus)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="all">Todos los estados</option>
            <option value="confirmed">Confirmado</option>
            <option value="pending">Pendiente</option>
          </select>

          <select
            aria-label="Ordenar movimientos"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc')
            }
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-emerald-600 ml-auto"
          >
            <option value="date_desc">Más recientes primero</option>
            <option value="date_asc">Más antiguos primero</option>
            <option value="amount_desc">Mayor monto</option>
            <option value="amount_asc">Menor monto</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:text-rose-900 cursor-pointer whitespace-nowrap"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Filtered Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 bg-white border border-slate-200 rounded-xl text-xs">
        <span className="text-slate-600">
          Mostrando <strong className="font-mono-num text-slate-900">{filtered.length}</strong>{' '}
          {filtered.length === 1 ? 'movimiento' : 'movimientos'}
        </span>
        <div className="flex flex-wrap items-center gap-5 font-mono-num">
          <span className="text-slate-500">
            Ingresos:{' '}
            <strong className="text-emerald-700">
              {formatMoney(filteredTotals.income, currency, hideAmounts)}
            </strong>
          </span>
          <span className="text-slate-500">
            Gastos:{' '}
            <strong className="text-rose-700">
              {formatMoney(filteredTotals.expense, currency, hideAmounts)}
            </strong>
          </span>
          <span className="text-slate-500">
            Neto:{' '}
            <strong className="text-slate-900">
              {formatMoney(filteredTotals.net, currency, hideAmounts)}
            </strong>
          </span>
        </div>
      </div>

      {/* High-Density Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No se encontraron movimientos con estos criterios
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Ajusta los filtros o registra un nuevo movimiento en este periodo.
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddTransaction('expense')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nuevo movimiento
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((tx) => {
                const safePhoto = sanitizeReceiptPhoto(tx.receiptPhoto);
                return (
                  <div key={tx.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 leading-snug">
                          {tx.concept}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {formatDisplayDate(tx.date)} · {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </p>
                      </div>
                      <div
                        className={`text-sm font-mono-num font-semibold whitespace-nowrap shrink-0 ${
                          tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.amount, currency, hideAmounts)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      <span>{tx.categoryName}</span>
                      {tx.budgetName && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-medium text-emerald-700">
                            Presupuesto: {tx.budgetName}
                          </span>
                        </>
                      )}
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleStatus(
                            tx.id,
                            tx.status === 'confirmed' ? 'pending' : 'confirmed'
                          )
                        }
                        className={`font-medium cursor-pointer ${
                          tx.status === 'confirmed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {tx.status === 'confirmed' ? 'Confirmado' : 'Pendiente'}
                      </button>
                    </div>

                    {tx.notes && (
                      <p className="text-xs text-slate-500 leading-relaxed">{tx.notes}</p>
                    )}

                    {(tx.tags.length > 0 || tx.referenceCode) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                        {tx.tags.length > 0 && (
                          <span>{tx.tags.map((t) => `#${t}`).join(' · ')}</span>
                        )}
                        {tx.referenceCode && (
                          <span className="font-mono-num">Ref: {tx.referenceCode}</span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <div>
                        {safePhoto && (
                          <button
                            type="button"
                            onClick={() => setViewingPhotoTx(tx)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            Ver foto
                          </button>
                        )}
                      </div>
                      {confirmDeleteId === tx.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => handleConfirmDelete(tx.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-rose-600 rounded hover:bg-rose-700 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Eliminar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                            aria-label="Cancelar eliminación"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            aria-label="Editar movimiento"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => handleDuplicate(tx)}
                            aria-label="Duplicar movimiento"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tx.id)}
                            aria-label="Eliminar movimiento"
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop High-Density Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-5 whitespace-nowrap">Fecha</th>
                    <th className="py-3 px-4">Gasto / Ingreso en</th>
                    <th className="py-3 px-4">Categoría y etiquetas</th>
                    <th className="py-3 px-4 whitespace-nowrap">Medio de pago</th>
                    <th className="py-3 px-4 whitespace-nowrap">Estado</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Monto</th>
                    <th className="py-3 px-5 text-right whitespace-nowrap">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((tx) => {
                    const safePhoto = sanitizeReceiptPhoto(tx.receiptPhoto);
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-5 font-mono-num text-xs text-slate-600 whitespace-nowrap align-top">
                          <div>{formatDisplayDate(tx.date)}</div>
                          {tx.referenceCode && (
                            <div className="text-[11px] text-slate-400 mt-0.5">{tx.referenceCode}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">{tx.concept}</span>
                            {safePhoto && (
                              <button
                                type="button"
                                onClick={() => setViewingPhotoTx(tx)}
                                title="Ver foto adjunta"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 cursor-pointer shrink-0"
                              >
                                <ImageIcon className="w-3 h-3" />
                                Foto
                              </button>
                            )}
                          </div>
                          {tx.notes && (
                            <p className="text-xs text-slate-500 mt-0.5 max-w-md leading-relaxed">
                              {tx.notes}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 align-top">
                          <div className="text-slate-800">{tx.categoryName}</div>
                          {tx.budgetName && (
                            <div className="text-[11px] font-medium text-emerald-700 mt-0.5">
                              Presupuesto: {tx.budgetName}
                            </div>
                          )}
                          {(tx.tags.length > 0 || tx.isRecurring) && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {tx.tags.map((t) => `#${t}`).join(' · ')}
                              {tx.tags.length > 0 && tx.isRecurring ? ' · ' : ''}
                              {tx.isRecurring ? 'Recurrente' : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap align-top">
                          {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap align-top">
                          <button
                            type="button"
                            onClick={() =>
                              onToggleStatus(
                                tx.id,
                                tx.status === 'confirmed' ? 'pending' : 'confirmed'
                              )
                            }
                            title="Cambiar estado"
                            className={`font-medium hover:underline cursor-pointer ${
                              tx.status === 'confirmed' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {tx.status === 'confirmed' ? 'Confirmado' : 'Pendiente'}
                          </button>
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap align-top ${
                            tx.type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatMoney(tx.amount, currency, hideAmounts)}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap align-top">
                          {confirmDeleteId === tx.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === tx.id}
                                onClick={() => handleConfirmDelete(tx.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-rose-600 rounded hover:bg-rose-700 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Eliminar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                                aria-label="Cancelar eliminación"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                title="Editar movimiento"
                                aria-label="Editar movimiento"
                                className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busyId === tx.id}
                                onClick={() => handleDuplicate(tx)}
                                title="Duplicar con fecha de hoy"
                                aria-label="Duplicar movimiento"
                                className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(tx.id)}
                                title="Eliminar movimiento"
                                aria-label="Eliminar movimiento"
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Receipt Photo Lightbox */}
      {viewingPhotoTx && sanitizeReceiptPhoto(viewingPhotoTx.receiptPhoto) && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setViewingPhotoTx(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {viewingPhotoTx.concept}
                </p>
                <p className="text-xs text-slate-500 font-mono-num">
                  {formatDisplayDate(viewingPhotoTx.date)} ·{' '}
                  {formatMoney(viewingPhotoTx.amount, currency, hideAmounts)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPhotoTx(null)}
                aria-label="Cerrar foto"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center max-h-[75vh]">
              <img
                src={sanitizeReceiptPhoto(viewingPhotoTx.receiptPhoto)}
                alt={`Comprobante de ${viewingPhotoTx.concept}`}
                className="max-h-[75vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
