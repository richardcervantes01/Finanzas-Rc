import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Plus, Tag as TagIcon, X } from 'lucide-react';
import {
  CategoryItem,
  CurrencyCode,
  DYNAMIC_NOTE_SNIPPETS,
  LIMITS,
  PAYMENT_METHODS,
  PaymentMethod,
  SUGGESTED_TAGS,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  getCurrencySymbol,
  getTodayISO,
  getYesterdayISO,
} from '../types/finance';
import { TransactionInput } from '../lib/financeService';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (input: TransactionInput, editingId?: string) => Promise<void>;
  onQuickCreateCategory: (name: string, type: TransactionType) => Promise<CategoryItem>;
  categories: CategoryItem[];
  userTags: TagItem[];
  currency: CurrencyCode;
  editingTransaction?: Transaction | null;
  defaultType?: TransactionType;
}

export function TransactionModal({
  open,
  onClose,
  onSave,
  onQuickCreateCategory,
  categories,
  userTags,
  currency,
  editingTransaction,
  defaultType = 'expense',
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(defaultType);
  const [date, setDate] = useState<string>(getTodayISO());
  const [amount, setAmount] = useState<string>('');
  const [concept, setConcept] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('yape');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [status, setStatus] = useState<TransactionStatus>('confirmed');
  const [isRecurring, setIsRecurring] = useState<boolean>(false);

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  const availableTagSuggestions = useMemo(() => {
    const set = new Set<string>();
    userTags.forEach((t) => set.add(t.name));
    SUGGESTED_TAGS.forEach((t) => set.add(t));
    return Array.from(set);
  }, [userTags]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowNewCat(false);
    setNewCatName('');
    setTagDraft('');

    if (editingTransaction) {
      setType(editingTransaction.type);
      setDate(editingTransaction.date);
      setAmount(String(editingTransaction.amount));
      setConcept(editingTransaction.concept);
      setCategoryId(editingTransaction.categoryId);
      setPaymentMethod(editingTransaction.paymentMethod);
      setSelectedTags(editingTransaction.tags || []);
      setNotes(editingTransaction.notes || '');
      setReferenceCode(editingTransaction.referenceCode || '');
      setStatus(editingTransaction.status || 'confirmed');
      setIsRecurring(Boolean(editingTransaction.isRecurring));
    } else {
      setType(defaultType);
      setDate(getTodayISO());
      setAmount('');
      setConcept('');
      const firstCat = categories.find((c) => c.type === defaultType);
      setCategoryId(firstCat?.id || '');
      setPaymentMethod('yape');
      setSelectedTags([]);
      setNotes('');
      setReferenceCode('');
      setStatus('confirmed');
      setIsRecurring(false);
    }
  }, [open, editingTransaction, defaultType, categories]);

  // Keep category synced when user switches Gasto <-> Ingreso
  useEffect(() => {
    if (!open) return;
    const valid = filteredCategories.some((c) => c.id === categoryId);
    if (!valid && filteredCategories.length > 0) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [type, filteredCategories, categoryId, open]);

  if (!open) return null;

  const currencySymbol = getCurrencySymbol(currency);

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
    if (!selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase()) && selectedTags.length < LIMITS.TAGS_MAX_COUNT) {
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
      setError(type === 'expense' ? 'Indica en qué realizaste el gasto.' : 'Indica de dónde proviene el ingreso.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Selecciona una fecha válida para la transacción.');
      return;
    }

    const cat =
      filteredCategories.find((c) => c.id === categoryId) ||
      filteredCategories[0] || { id: 'cat_otros_gastos', name: 'Otros' };

    setSaving(true);
    try {
      await onSave(
        {
          type,
          date,
          amount: Number(parsedAmount.toFixed(2)),
          concept: concept.trim().slice(0, LIMITS.CONCEPT_MAX),
          categoryId: cat.id,
          categoryName: cat.name,
          paymentMethod,
          tags: selectedTags,
          notes: notes.trim().slice(0, LIMITS.NOTES_MAX),
          referenceCode: referenceCode.trim().slice(0, LIMITS.REFERENCE_MAX),
          status,
          isRecurring,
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
              Guarda fecha, monto, medio de pago, categoría, etiquetas y observaciones.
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

          {/* Payment Method Grid */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Medio de pago
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PAYMENT_METHODS.map((pm) => {
                const active = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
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

          {/* Tags Dynamic Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="tx-tag-input" className="block text-xs font-medium text-slate-700">
                Etiquetas ({selectedTags.length}/{LIMITS.TAGS_MAX_COUNT})
              </label>
              <span className="text-[11px] text-slate-400">
                Haz clic para seleccionar o escribe una nueva
              </span>
            </div>

            <div className="flex items-center gap-2 mb-2.5">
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
                  placeholder="Añadir etiqueta personalizada y presionar Enter"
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
              <div className="flex flex-wrap gap-1.5 mb-2.5">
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

          {/* Dynamic Observations */}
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
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 mr-1">Insertar rápido:</span>
              {DYNAMIC_NOTE_SNIPPETS.map((snippet) => (
                <button
                  key={snippet.label}
                  type="button"
                  onClick={() => handleAppendNoteSnippet(snippet.text)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                >
                  + {snippet.label}
                </button>
              ))}
            </div>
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

          {/* Footer actions inside form */}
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
              disabled={saving}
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
    </div>
  );
}
