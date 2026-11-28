import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import {
  ACCENT_COLORS,
  AccentColor,
  CategoryItem,
  CurrencyCode,
  LIMITS,
  TagItem,
  Transaction,
  TransactionType,
  formatMoney,
} from '../types/finance';

interface TagsAndCategoriesViewProps {
  tags: TagItem[];
  categories: CategoryItem[];
  transactions: Transaction[];
  currency: CurrencyCode;
  hideAmounts: boolean;
  onCreateTag: (input: { name: string; color: AccentColor; description: string }) => Promise<void>;
  onUpdateTag: (
    id: string,
    input: { name: string; color: AccentColor; description: string }
  ) => Promise<void>;
  onDeleteTag: (id: string) => Promise<void>;
  onCreateCategory: (input: {
    name: string;
    type: TransactionType;
    color: AccentColor;
  }) => Promise<CategoryItem>;
  onDeleteCategory: (id: string) => Promise<void>;
  onInspectTag: (tagName: string) => void;
}

export function TagsAndCategoriesView({
  tags,
  categories,
  transactions,
  currency,
  hideAmounts,
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
  onCreateCategory,
  onDeleteCategory,
  onInspectTag,
}: TagsAndCategoriesViewProps) {
  const [section, setSection] = useState<'tags' | 'categories'>('tags');

  // Tag form state
  const [editingTag, setEditingTag] = useState<TagItem | null>(null);
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState<AccentColor>('emerald');
  const [tagDesc, setTagDesc] = useState('');
  const [savingTag, setSavingTag] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);
  const [confirmDeleteTagId, setConfirmDeleteTagId] = useState<string | null>(null);

  // Category form state
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('expense');
  const [catColor, setCatColor] = useState<AccentColor>('slate');
  const [savingCat, setSavingCat] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);

  // Combine saved tags with any ad-hoc tags already used in transactions
  const tagAnalytics = useMemo(() => {
    const map = new Map<
      string,
      {
        id?: string;
        name: string;
        color: AccentColor;
        description: string;
        expenseTotal: number;
        incomeTotal: number;
        count: number;
        saved: boolean;
      }
    >();

    for (const t of tags) {
      map.set(t.name.toLowerCase(), {
        id: t.id,
        name: t.name,
        color: t.color,
        description: t.description,
        expenseTotal: 0,
        incomeTotal: 0,
        count: 0,
        saved: true,
      });
    }

    for (const tx of transactions) {
      for (const rawTag of tx.tags) {
        const key = rawTag.toLowerCase();
        const entry = map.get(key) || {
          name: rawTag,
          color: 'slate' as AccentColor,
          description: 'Etiqueta utilizada en movimientos',
          expenseTotal: 0,
          incomeTotal: 0,
          count: 0,
          saved: false,
        };
        entry.count += 1;
        if (tx.type === 'expense') entry.expenseTotal += tx.amount;
        else entry.incomeTotal += tx.amount;
        map.set(key, entry);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.expenseTotal + b.incomeTotal - (a.expenseTotal + a.incomeTotal));
  }, [tags, transactions]);

  const handleSaveTag = async (e: React.FormEvent) => {
    e.preventDefault();
    setTagError(null);
    const clean = tagName.trim().replace(/^#+/, '');
    if (!clean) {
      setTagError('Escribe un nombre para la etiqueta.');
      return;
    }
    setSavingTag(true);
    try {
      if (editingTag) {
        await onUpdateTag(editingTag.id, {
          name: clean,
          color: tagColor,
          description: tagDesc.trim(),
        });
      } else {
        await onCreateTag({
          name: clean,
          color: tagColor,
          description: tagDesc.trim(),
        });
      }
      setEditingTag(null);
      setTagName('');
      setTagDesc('');
      setTagColor('emerald');
    } catch (err) {
      setTagError(err instanceof Error ? err.message : 'Error al guardar la etiqueta.');
    } finally {
      setSavingTag(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    if (!catName.trim()) {
      setCatError('Escribe un nombre para la categoría.');
      return;
    }
    setSavingCat(true);
    try {
      await onCreateCategory({
        name: catName.trim(),
        type: catType,
        color: catColor,
      });
      setCatName('');
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Error al crear la categoría.');
    } finally {
      setSavingCat(false);
    }
  };

  const getColorHex = (color: AccentColor) =>
    ACCENT_COLORS.find((c) => c.id === color)?.hex ?? '#475569';

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSection('tags')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              section === 'tags'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Etiquetas de gastos ({tagAnalytics.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('categories')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              section === 'categories'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Categorías ({categories.length})
          </button>
        </div>
      </div>

      {section === 'tags' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Create / Edit Tag Form */}
          <form
            onSubmit={handleSaveTag}
            className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                {editingTag ? 'Editar etiqueta' : 'Nueva etiqueta'}
              </h2>
              {editingTag && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTag(null);
                    setTagName('');
                    setTagDesc('');
                    setTagColor('emerald');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Cancelar
                </button>
              )}
            </div>

            {tagError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {tagError}
              </div>
            )}

            <div>
              <label htmlFor="tag-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nombre de la etiqueta
              </label>
              <input
                id="tag-name"
                type="text"
                required
                maxLength={LIMITS.TAG_NAME_MAX}
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                placeholder="Ej. Fijo, Viaje, Reembolsable"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Color identificador
              </span>
              <div className="grid grid-cols-4 gap-2">
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setTagColor(c.id)}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-[11px] transition-colors cursor-pointer ${
                      tagColor === c.id
                        ? 'border-slate-900 bg-slate-50 text-slate-900 font-medium'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span className="truncate">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="tag-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
                Descripción (opcional)
              </label>
              <input
                id="tag-desc"
                type="text"
                maxLength={LIMITS.TAG_DESC_MAX}
                value={tagDesc}
                onChange={(e) => setTagDesc(e.target.value)}
                placeholder="Cuándo usar esta etiqueta..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <button
              type="submit"
              disabled={savingTag}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {savingTag ? 'Guardando...' : editingTag ? 'Guardar cambios' : 'Crear etiqueta'}
            </button>
          </form>

          {/* Tags Analytics List */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Resumen por etiqueta
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Agrupa gastos e ingresos transversales (por proyecto, persona o prioridad)
              </p>
            </div>

            {tagAnalytics.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Aún no tienes etiquetas creadas ni aplicadas a movimientos.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tagAnalytics.map((item) => (
                  <div
                    key={item.name}
                    className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs mt-1.5 shrink-0"
                        style={{ backgroundColor: getColorHex(item.color) }}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900">
                          #{item.name}
                          <span className="text-xs font-normal text-slate-400 ml-2">
                            {item.count} {item.count === 1 ? 'movimiento' : 'movimientos'}
                          </span>
                        </div>
                        {item.description && (
                          <p className="text-xs text-slate-500 mt-0.5 truncate max-w-md">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <div className="text-right font-mono-num text-xs">
                        <div className="text-slate-900 font-medium">
                          Gastos: {formatMoney(item.expenseTotal, currency, hideAmounts)}
                        </div>
                        {item.incomeTotal > 0 && (
                          <div className="text-emerald-700">
                            Ingresos: {formatMoney(item.incomeTotal, currency, hideAmounts)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {item.count > 0 && (
                          <button
                            type="button"
                            onClick={() => onInspectTag(item.name)}
                            title="Ver movimientos con esta etiqueta"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-white cursor-pointer"
                          >
                            Ver
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}

                        {item.saved && item.id && (
                          confirmDeleteTagId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteTag(item.id!);
                                  setConfirmDeleteTagId(null);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-rose-600 rounded cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                Borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTagId(null)}
                                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const raw = tags.find((t) => t.id === item.id);
                                  if (raw) {
                                    setEditingTag(raw);
                                    setTagName(raw.name);
                                    setTagColor(raw.color);
                                    setTagDesc(raw.description || '');
                                  }
                                }}
                                aria-label="Editar etiqueta"
                                className="p-1.5 text-slate-400 hover:text-slate-900 rounded cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTagId(item.id!)}
                                aria-label="Eliminar etiqueta"
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Create Category Form */}
          <form
            onSubmit={handleSaveCategory}
            className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Nueva categoría personalizada
            </h2>

            {catError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {catError}
              </div>
            )}

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">Tipo</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCatType('expense')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    catType === 'expense' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Gasto
                </button>
                <button
                  type="button"
                  onClick={() => setCatType('income')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    catType === 'income' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Ingreso
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="cat-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nombre de la categoría
              </label>
              <input
                id="cat-name"
                type="text"
                required
                maxLength={48}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Ej. Mascotas, Gimnasio, Bonos"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">Color</span>
              <div className="grid grid-cols-4 gap-2">
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCatColor(c.id)}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-[11px] cursor-pointer ${
                      catColor === c.id
                        ? 'border-slate-900 bg-slate-50 text-slate-900 font-medium'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span className="truncate">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingCat}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {savingCat ? 'Guardando...' : 'Crear categoría'}
            </button>
          </form>

          {/* Categories List */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Catálogo de categorías
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Categorías base incluidas y personalizadas por tu cuenta
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {categories.map((cat) => {
                const count = transactions.filter((t) => t.categoryId === cat.id).length;
                return (
                  <div
                    key={cat.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: getColorHex(cat.color) }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{cat.name}</p>
                        <p className="text-xs text-slate-500">
                          {cat.type === 'income' ? 'Ingreso' : 'Gasto'} ·{' '}
                          {cat.isDefault ? 'Predefinida' : 'Personalizada'} · {count} mov.
                        </p>
                      </div>
                    </div>

                    {!cat.isDefault && (
                      confirmDeleteCatId === cat.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteCategory(cat.id);
                              setConfirmDeleteCatId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-rose-600 rounded cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Borrar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCatId(null)}
                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCatId(cat.id)}
                          aria-label="Eliminar categoría"
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
