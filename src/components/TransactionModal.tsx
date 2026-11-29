import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  Budget,
  CategoryItem,
  CurrencyCode,
  DYNAMIC_NOTE_SNIPPETS,
  LIMITS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Period,
  SUGGESTED_TAGS,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  computeBudgetBalances,
  formatMoney,
  formatPeriodRange,
  getCurrencySymbol,
  getTodayISO,
  getYesterdayISO,
  sanitizeReceiptPhoto,
} from '../types/finance';
import { TransactionInput } from '../lib/financeService';
import { compressReceiptImage } from '../lib/imageCompression';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (input: TransactionInput, editingId?: string) => Promise<void>;
  onQuickCreateCategory: (name: string, type: TransactionType) => Promise<CategoryItem>;
  categories: CategoryItem[];
  userTags: TagItem[];
  activePeriod: Period | null;
  periodBudgets: Budget[];
  periodTransactions: Transaction[];
  currency: CurrencyCode;
  editingTransaction?: Transaction | null;
  defaultType?: TransactionType;
  defaultBudgetId?: string;
}

export function TransactionModal({
  open,
  onClose,
  onSave,
  onQuickCreateCategory,
  categories,
  userTags,
  activePeriod,
  periodBudgets,
  periodTransactions,
  currency,
  editingTransaction,
  defaultType = 'expense',
  defaultBudgetId = '',
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(defaultType);
  const [date, setDate] = useState<string>(getTodayISO());
  const [amount, setAmount] = useState<string>('');
  const [concept, setConcept] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [budgetId, setBudgetId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('yape');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [status, setStatus] = useState<TransactionStatus>('confirmed');
  const [isRecurring, setIsRecurring] = useState<boolean>(false);
  const [receiptPhoto, setReceiptPhoto] = useState<string>('');
  const [processingPhoto, setProcessingPhoto] = useState<boolean>(false);
  const [photoPreviewOpen, setPhotoPreviewOpen] = useState<boolean>(false);

  // Collapsed by default per user preference
  const [paymentSectionOpen, setPaymentSectionOpen] = useState<boolean>(false);
  const [tagsSectionOpen, setTagsSectionOpen] = useState<boolean>(false);
  const [quickNotesOpen, setQuickNotesOpen] = useState<boolean>(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  // Exclude editing transaction when previewing live budget balances
  const budgetSummaries = useMemo(() => {
    const baseTxs = editingTransaction
      ? periodTransactions.filter((t) => t.id !== editingTransaction.id)
      : periodTransactions;
    return computeBudgetBalances(periodBudgets, baseTxs);
  }, [periodBudgets, periodTransactions, editingTransaction]);

  const selectedBudgetSummary = useMemo(
    () => budgetSummaries.find((s) => s.budget.id === budgetId) || null,
    [budgetSummaries, budgetId]
  );

  const availableTagSuggestions = useMemo(() => {
    const set = new Set<string>();
    periodBudgets.forEach((b) => set.add(b.categoryName));
    userTags.forEach((t) => set.add(t.name));
    SUGGESTED_TAGS.forEach((t) => set.add(t));
    return Array.from(set);
  }, [periodBudgets, userTags]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowNewCat(false);
    setNewCatName('');
    setTagDraft('');
    setPaymentSectionOpen(false);
    setTagsSectionOpen(false);
    setQuickNotesOpen(false);
    setPhotoPreviewOpen(false);
    setProcessingPhoto(false);

    if (editingTransaction) {
      setType(editingTransaction.type);
      setDate(editingTransaction.date);
      setAmount(String(editingTransaction.amount));
      setConcept(editingTransaction.concept);
      setCategoryId(editingTransaction.categoryId);
      setBudgetId(editingTransaction.budgetId || '');
      setPaymentMethod(editingTransaction.paymentMethod);
      setSelectedTags(editingTransaction.tags || []);
      setNotes(editingTransaction.notes || '');
      setReferenceCode(editingTransaction.referenceCode || '');
      setStatus(editingTransaction.status || 'confirmed');
      setIsRecurring(Boolean(editingTransaction.isRecurring));
      setReceiptPhoto(sanitizeReceiptPhoto(editingTransaction.receiptPhoto));
    } else {
      setType(defaultType);
      const today = getTodayISO();
      if (activePeriod && (today < activePeriod.startDate || today > activePeriod.endDate)) {
        setDate(activePeriod.startDate);
      } else {
        setDate(today);
      }
      setAmount('');
      setConcept('');
      const targetBudget = defaultBudgetId
        ? periodBudgets.find((b) => b.id === defaultBudgetId)
        : undefined;
      setBudgetId(defaultType === 'expense' && targetBudget ? targetBudget.id : '');

      const matchedCat =
        targetBudget &&
        categories.find((c) => c.id === targetBudget.categoryId && c.type === defaultType);
      const firstCat = matchedCat || categories.find((c) => c.type === defaultType);
      setCategoryId(firstCat?.id || '');
      setPaymentMethod('yape');
      setSelectedTags(targetBudget ? [targetBudget.categoryName] : []);
      setNotes('');
      setReferenceCode('');
      setStatus('confirmed');
      setIsRecurring(false);
      setReceiptPhoto('');
    }
  }, [open, editingTransaction, defaultType, defaultBudgetId, categories, activePeriod, periodBudgets]);

  // Keep category synced when user switches Gasto <-> Ingreso
  useEffect(() => {
    if (!open) return;
    const valid = filteredCategories.some((c) => c.id === categoryId);
    if (!valid && filteredCategories.length > 0) {
      setCategoryId(filteredCategories[0].id);
    }
    if (type === 'income') {
      setBudgetId('');
    }
  }, [type, filteredCategories, categoryId, open]);

  if (!open) return null;

  const currencySymbol = getCurrencySymbol(currency);
  const parsedDraftAmount = parseFloat(amount.replace(',', '.'));
  const validDraftAmount = Number.isFinite(parsedDraftAmount) && parsedDraftAmount > 0 ? parsedDraftAmount : 0;

  const handleBudgetSelect = (nextBudgetId: string) => {
    setBudgetId(nextBudgetId);
    const chosen = periodBudgets.find((b) => b.id === nextBudgetId);
    if (chosen) {
      // Sync category if budget is linked to an expense category
      if (filteredCategories.some((c) => c.id === chosen.categoryId)) {
        setCategoryId(chosen.categoryId);
      }
      // Also ensure budget tag is included in transaction tags
      setSelectedTags((prev) => {
        if (prev.some((t) => t.toLowerCase() === chosen.categoryName.toLowerCase())) return prev;
        if (prev.length >= LIMITS.TAGS_MAX_COUNT) return prev;
        return [chosen.categoryName.slice(0, LIMITS.TAG_NAME_MAX), ...prev];
      });
    }
  };

  const toggleTag = (tagName: string) => {
    const clean = tagName.trim().replace(/^#+/, '').slice(0, LIMITS.TAG_NAME_MAX);
    if (!clean) return;
    setSelectedTags((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === clean.toLowerCase());
      if (exists) {
        return prev.filter((t) => t.toLowerCase() !== clean.toLowerCase());
      }
      if (prev.length >= LIMITS.TAGS_MAX_COUNT) return prev;
      return [...prev, clean];
    });
  };

  const handleAddDraftTag = () => {
    const clean = tagDraft.trim().replace(/^#+/, '').slice(0, LIMITS.TAG_NAME_MAX);
    if (!clean) return;
    if (
      !selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase()) &&
      selectedTags.length < LIMITS.TAGS_MAX_COUNT
    ) {
      setSelectedTags((prev) => [...prev, clean]);
    }
    setTagDraft('');
  };

  const handleAppendNoteSnippet = (snippetText: string) => {
    setNotes((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return snippetText;
      if (trimmed.toLowerCase().includes(snippetText.toLowerCase())) return prev;
      const combined = `${trimmed} ${snippetText}`;
      return combined.slice(0, LIMITS.NOTES_MAX);
    });
  };

  const handleCreateQuickCategory = async () => {
    const clean = newCatName.trim();
    if (!clean) return;
    setSavingCat(true);
    try {
      const created = await onQuickCreateCategory(clean, type);
      setCategoryId(created.id);
      setNewCatName('');
      setShowNewCat(false);
    } catch {
      setError('No se pudo crear la categoría.');
    } finally {
      setSavingCat(false);
    }
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so the user can re-pick the same photo if needed
    e.target.value = '';
    if (!file) return;
    setError(null);
    setProcessingPhoto(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptPhoto(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo adjuntar la foto.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = parseFloat(amount.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un monto mayor a 0.');
      return;
    }
    if (parsedAmount > LIMITS.AMOUNT_MAX) {
      setError('El monto excede el límite permitido.');
      return;
    }
    if (!concept.trim()) {
      setError(
        type === 'expense'
          ? 'Indica en qué realizaste el gasto.'
          : 'Indica de dónde proviene el ingreso.'
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Selecciona una fecha válida para la transacción.');
      return;
    }

    const cat =
      filteredCategories.find((c) => c.id === categoryId) ||
      filteredCategories[0] || { id: 'cat_otros_gastos', name: 'Otros' };

    const linkedBudget =
      type === 'expense' && budgetId
        ? periodBudgets.find((b) => b.id === budgetId)
        : undefined;

    const finalTags = [...selectedTags];
    if (
      linkedBudget &&
      !finalTags.some((t) => t.toLowerCase() === linkedBudget.categoryName.toLowerCase()) &&
      finalTags.length < LIMITS.TAGS_MAX_COUNT
    ) {
      finalTags.unshift(linkedBudget.categoryName.slice(0, LIMITS.TAG_NAME_MAX));
    }

    setSaving(true);
    try {
      await onSave(
        {
          periodId: editingTransaction?.periodId || activePeriod?.id || '',
          budgetId: linkedBudget?.id || '',
          budgetName: linkedBudget?.categoryName || '',
          type,
          date,
          amount: Number(parsedAmount.toFixed(2)),
          concept: concept.trim().slice(0, LIMITS.CONCEPT_MAX),
          categoryId: cat.id,
          categoryName: cat.name,
          paymentMethod,
          tags: finalTags,
          notes: notes.trim().slice(0, LIMITS.NOTES_MAX),
          referenceCode: referenceCode.trim().slice(0, LIMITS.REFERENCE_MAX),
          status,
          isRecurring,
          receiptPhoto: sanitizeReceiptPhoto(receiptPhoto),
        },
        editingTransaction?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl h-full bg-white border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {editingTransaction ? 'Editar movimiento' : 'Registrar movimiento'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activePeriod
                ? `Período activo: ${activePeriod.name} (${formatPeriodRange(activePeriod.startDate, activePeriod.endDate)})`
                : 'Guarda fecha, monto, medio de pago, etiqueta de presupuesto y observaciones.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Type Segmented Control */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Gasto
            </button>
            <button
              type="button"
              onClick={() => setType('income')}
              className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ingreso
            </button>
          </div>

          {/* Amount & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                Monto ({currency})
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono-num font-semibold text-slate-500">
                  {currencySymbol}
                </span>
                <input
                  id="tx-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-11 pr-3.5 py-2.5 text-base font-mono-num font-semibold border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700">
                  Fecha de transacción
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setDate(getTodayISO())}
                    className="text-slate-500 hover:text-slate-900 underline cursor-pointer"
                  >
                    Hoy
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setDate(getYesterdayISO())}
                    className="text-slate-500 hover:text-slate-900 underline cursor-pointer"
                  >
                    Ayer
                  </button>
                </div>
              </div>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="tx-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-mono-num border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Budget Tag Deduction Selector (for Expenses) */}
          {type === 'expense' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tx-budget" className="block text-xs font-semibold text-slate-800">
                  Etiqueta de presupuesto a descontar
                </label>
                <span className="text-[11px] text-slate-500">
                  Rebaja automáticamente el saldo
                </span>
              </div>
              <select
                id="tx-budget"
                value={budgetId}
                onChange={(e) => handleBudgetSelect(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
              >
                <option value="">Sin etiqueta de presupuesto (solo categoría)</option>
                {budgetSummaries.map((s) => (
                  <option key={s.budget.id} value={s.budget.id}>
                    {s.budget.categoryName} — Disponible: {formatMoney(s.remainingAmount, currency)}
                  </option>
                ))}
              </select>

              {selectedBudgetSummary && (
                <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
                  <span className="text-slate-600">
                    Saldo actual:{' '}
                    <strong className="text-slate-900">
                      {formatMoney(selectedBudgetSummary.remainingAmount, currency)}
                    </strong>
                  </span>
                  {validDraftAmount > 0 && (
                    <span
                      className={
                        selectedBudgetSummary.remainingAmount - validDraftAmount >= 0
                          ? 'text-emerald-700 font-semibold'
                          : 'text-rose-700 font-semibold'
                      }
                    >
                      Nuevo saldo:{' '}
                      {formatMoney(
                        selectedBudgetSummary.remainingAmount - validDraftAmount,
                        currency
                      )}
                    </span>
                  )}
                </div>
              )}

              {budgetSummaries.length === 0 && (
                <p className="text-[11px] text-slate-500">
                  Aún no creas etiquetas de presupuesto para este período. Puedes crearlas en la pestaña «Presupuesto».
                </p>
              )}
            </div>
          )}

          {/* Gasto en / Ingreso en */}
          <div>
            <label htmlFor="tx-concept" className="block text-xs font-medium text-slate-700 mb-1.5">
              {type === 'expense' ? 'Gasto en' : 'Ingreso en'}
            </label>
            <input
              id="tx-concept"
              type="text"
              required
              maxLength={LIMITS.CONCEPT_MAX}
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder={
                type === 'expense'
                  ? 'Ej. Supermercado Plaza Vea, Pago de luz, Almuerzo...'
                  : 'Ej. Sueldo mensual, Proyecto cliente, Reembolso...'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          {/* Category + Quick Add */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="tx-category" className="block text-xs font-medium text-slate-700">
                Categoría
              </label>
              <button
                type="button"
                onClick={() => setShowNewCat((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva categoría
              </button>
            </div>
            <select
              id="tx-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            >
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            {showNewCat && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  maxLength={48}
                  placeholder={`Nombre de categoría de ${type === 'expense' ? 'gasto' : 'ingreso'}`}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <button
                  type="button"
                  disabled={savingCat || !newCatName.trim()}
                  onClick={handleCreateQuickCategory}
                  className="px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {savingCat ? 'Guardando...' : 'Agregar'}
                </button>
              </div>
            )}
          </div>

          {/* Payment Method Collapsible Section */}
          <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setPaymentSectionOpen((v) => !v)}
              aria-expanded={paymentSectionOpen}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <span className="block text-xs font-medium text-slate-700">Medio de pago</span>
                <span className="block text-xs font-semibold text-slate-900 mt-0.5 truncate">
                  {PAYMENT_METHOD_LABELS[paymentMethod]}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                <span>{paymentSectionOpen ? 'Ocultar' : 'Cambiar'}</span>
                {paymentSectionOpen ? (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {paymentSectionOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {PAYMENT_METHODS.map((pm) => {
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(pm.id);
                          setPaymentSectionOpen(false);
                        }}
                        className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-medium truncate">{pm.label}</div>
                        <div
                          className={`text-[11px] truncate mt-0.5 ${
                            active ? 'text-slate-300' : 'text-slate-400'
                          }`}
                        >
                          {pm.group}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Tags Collapsible Section */}
          <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setTagsSectionOpen((v) => !v)}
              aria-expanded={tagsSectionOpen}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <span className="block text-xs font-medium text-slate-700">
                  Etiquetas ({selectedTags.length}/{LIMITS.TAGS_MAX_COUNT})
                </span>
                <span className="block text-xs text-slate-500 mt-0.5 truncate">
                  {selectedTags.length > 0
                    ? selectedTags.map((t) => `#${t}`).join(' · ')
                    : 'Sin etiquetas seleccionadas (opcional)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                <span>{tagsSectionOpen ? 'Ocultar' : 'Elegir'}</span>
                {tagsSectionOpen ? (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {tagsSectionOpen && (
              <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <TagIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="tx-tag-input"
                      type="text"
                      value={tagDraft}
                      maxLength={LIMITS.TAG_NAME_MAX}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDraftTag();
                        }
                      }}
                      placeholder="Añadir etiqueta y presionar Enter"
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddDraftTag}
                    disabled={!tagDraft.trim() || selectedTags.length >= LIMITS.TAGS_MAX_COUNT}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    Añadir
                  </button>
                </div>

                {selectedTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTags.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleTag(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <span>#{t}</span>
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {availableTagSuggestions
                    .filter((s) => !selectedTags.some((t) => t.toLowerCase() === s.toLowerCase()))
                    .slice(0, 10)
                    .map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => toggleTag(suggestion)}
                        disabled={selectedTags.length >= LIMITS.TAGS_MAX_COUNT}
                        className="px-2.5 py-1 text-xs rounded-md border border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-900 transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        + {suggestion}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Dynamic Observations + Collapsed Quick Snippets */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="tx-notes" className="block text-xs font-medium text-slate-700">
                Observaciones
              </label>
              <span className="text-[11px] font-mono-num text-slate-400">
                {notes.length}/{LIMITS.NOTES_MAX}
              </span>
            </div>
            <textarea
              id="tx-notes"
              rows={3}
              maxLength={LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anota detalles útiles, cuotas, persona con quien compartiste el gasto o referencias..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 resize-y"
            />
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setQuickNotesOpen((v) => !v)}
                aria-expanded={quickNotesOpen}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {quickNotesOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>Insertar rápido</span>
              </button>

              {quickNotesOpen && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {DYNAMIC_NOTE_SNIPPETS.map((snippet) => (
                    <button
                      key={snippet.label}
                      type="button"
                      onClick={() => handleAppendNoteSnippet(snippet.text)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                    >
                      + {snippet.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Optional Receipt Photo Section (Take Photo or Attach) */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" />
                <div>
                  <span className="block text-xs font-medium text-slate-800">
                    Foto o comprobante <span className="text-slate-400 font-normal">(opcional)</span>
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Guarda una foto de tu boleta, voucher o captura de pago
                  </span>
                </div>
              </div>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoFileChange}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoFileChange}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:border-slate-300 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{processingPhoto ? 'Procesando...' : 'Tomar foto'}</span>
              </button>
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:border-slate-300 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Paperclip className="w-4 h-4 text-slate-600 shrink-0" />
                <span>{processingPhoto ? 'Procesando...' : 'Adjuntar'}</span>
              </button>
            </div>

            {receiptPhoto && (
              <div className="flex items-center gap-3 p-2.5 rounded-lg bg-white border border-slate-200">
                <button
                  type="button"
                  onClick={() => setPhotoPreviewOpen(true)}
                  className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                  title="Ver imagen completa"
                >
                  <img
                    src={receiptPhoto}
                    alt="Vista previa del comprobante"
                    className="w-full h-full object-cover"
                  />
                </button>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-slate-900">Foto adjunta lista</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Toca la miniatura para ampliarla
                  </p>
                  <button
                    type="button"
                    onClick={() => setReceiptPhoto('')}
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 hover:text-rose-900 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Quitar foto
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Additional Useful Financial Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="tx-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
                N° de operación / Comprobante (opcional)
              </label>
              <input
                id="tx-ref"
                type="text"
                maxLength={LIMITS.REFERENCE_MAX}
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="Ej. OP-482910 o B001-124"
                className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="tx-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Estado del movimiento
              </label>
              <select
                id="tx-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-emerald-600"
              >
                <option value="confirmed">Confirmado / Pagado</option>
                <option value="pending">Pendiente / Programado</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isRecurring}
              onChange={(e) => setIsRecurring(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-emerald-600"
            />
            <span>Marcar como movimiento recurrente (ej. alquiler, suscripciones, sueldo)</span>
          </label>

          {/* Footer actions */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || processingPhoto}
              className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              {saving
                ? 'Guardando...'
                : editingTransaction
                ? 'Guardar cambios'
                : type === 'expense'
                ? 'Guardar gasto'
                : 'Guardar ingreso'}
            </button>
          </div>
        </form>
      </div>

      {/* Full-size receipt preview */}
      {photoPreviewOpen && receiptPhoto && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPhotoPreviewOpen(false);
          }}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-800">Vista previa del comprobante</span>
              <button
                type="button"
                onClick={() => setPhotoPreviewOpen(false)}
                aria-label="Cerrar vista previa"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center max-h-[75vh]">
              <img
                src={receiptPhoto}
                alt="Comprobante adjunto"
                className="max-h-[75vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
