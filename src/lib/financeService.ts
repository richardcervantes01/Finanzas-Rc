import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AccentColor,
  Budget,
  CategoryItem,
  CurrencyCode,
  LIMITS,
  PaymentMethod,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
  generateDocId,
  getCurrentMonthISO,
  getTodayISO,
  sanitizeId,
} from '../types/finance';

function clampString(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

function sanitizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().replace(/^#+/, '').slice(0, LIMITS.TAG_NAME_MAX);
    if (t.length > 0 && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      cleaned.push(t);
    }
    if (cleaned.length >= LIMITS.TAGS_MAX_COUNT) break;
  }
  return cleaned;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const fallbackName =
      clampString(user.displayName || '', LIMITS.DISPLAY_NAME_MAX) ||
      clampString((user.email || 'Usuario').split('@')[0], LIMITS.DISPLAY_NAME_MAX) ||
      'Usuario';
    const email = clampString(user.email || 'usuario@local.app', 160);
    const payload = {
      uid: user.uid,
      displayName: fallbackName,
      email,
      currency: 'PEN' as CurrencyCode,
      monthlyIncomeGoal: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid: user.uid,
      displayName: fallbackName,
      email,
      currency: 'PEN',
      monthlyIncomeGoal: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: {
    displayName: string;
    currency: CurrencyCode;
    monthlyIncomeGoal: number;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeName = clampString(updates.displayName, LIMITS.DISPLAY_NAME_MAX) || 'Usuario';
  const safeGoal = Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Number(updates.monthlyIncomeGoal) || 0));
  try {
    await updateDoc(ref, {
      displayName: safeName,
      currency: updates.currency,
      monthlyIncomeGoal: safeGoal,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export function subscribeTransactions(
  uid: string,
  onData: (items: Transaction[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}/transactions`;
  const q = query(collection(db, 'users', uid, 'transactions'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: Transaction[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Transaction, 'id'>),
      }));
      list.sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export function subscribeBudgets(
  uid: string,
  onData: (items: Budget[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}/budgets`;
  const q = query(collection(db, 'users', uid, 'budgets'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: Budget[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Budget, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export function subscribeTags(
  uid: string,
  onData: (items: TagItem[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}/tags`;
  const q = query(collection(db, 'users', uid, 'tags'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: TagItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TagItem, 'id'>),
      }));
      list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export function subscribeCategories(
  uid: string,
  onData: (items: CategoryItem[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}/categories`;
  const q = query(collection(db, 'users', uid, 'categories'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: CategoryItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CategoryItem, 'id'>),
      }));
      list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export interface TransactionInput {
  type: TransactionType;
  date: string;
  amount: number;
  concept: string;
  categoryId: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  tags: string[];
  notes: string;
  referenceCode: string;
  status: TransactionStatus;
  isRecurring: boolean;
}

export async function createTransaction(uid: string, input: TransactionInput): Promise<string> {
  const txId = generateDocId('tx');
  const path = `users/${uid}/transactions/${txId}`;
  const safeAmount = Math.max(0.01, Math.min(LIMITS.AMOUNT_MAX, Number(input.amount)));
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayISO();

  try {
    await setDoc(doc(db, 'users', uid, 'transactions', txId), {
      userId: uid,
      type: input.type,
      date: safeDate,
      amount: Number(safeAmount.toFixed(2)),
      concept: clampString(input.concept, LIMITS.CONCEPT_MAX) || 'Movimiento',
      categoryId: sanitizeId(input.categoryId),
      categoryName: clampString(input.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'Otros',
      paymentMethod: input.paymentMethod,
      tags: sanitizeTags(input.tags),
      notes: clampString(input.notes, LIMITS.NOTES_MAX),
      referenceCode: clampString(input.referenceCode, LIMITS.REFERENCE_MAX),
      status: input.status,
      isRecurring: Boolean(input.isRecurring),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  uid: string,
  txId: string,
  input: TransactionInput
): Promise<void> {
  const path = `users/${uid}/transactions/${txId}`;
  const safeAmount = Math.max(0.01, Math.min(LIMITS.AMOUNT_MAX, Number(input.amount)));
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayISO();

  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', txId), {
      type: input.type,
      date: safeDate,
      amount: Number(safeAmount.toFixed(2)),
      concept: clampString(input.concept, LIMITS.CONCEPT_MAX) || 'Movimiento',
      categoryId: sanitizeId(input.categoryId),
      categoryName: clampString(input.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'Otros',
      paymentMethod: input.paymentMethod,
      tags: sanitizeTags(input.tags),
      notes: clampString(input.notes, LIMITS.NOTES_MAX),
      referenceCode: clampString(input.referenceCode, LIMITS.REFERENCE_MAX),
      status: input.status,
      isRecurring: Boolean(input.isRecurring),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTransactionStatus(
  uid: string,
  txId: string,
  status: TransactionStatus
): Promise<void> {
  const path = `users/${uid}/transactions/${txId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'transactions', txId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(uid: string, txId: string): Promise<void> {
  const path = `users/${uid}/transactions/${txId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface BudgetInput {
  categoryId: string;
  categoryName: string;
  month: string;
  limitAmount: number;
  alertThreshold: number;
  notes: string;
}

export async function createBudget(uid: string, input: BudgetInput): Promise<string> {
  const budgetId = generateDocId('bgt');
  const path = `users/${uid}/budgets/${budgetId}`;
  const safeLimit = Math.max(1, Math.min(LIMITS.AMOUNT_MAX, Number(input.limitAmount)));
  const safeThreshold = Math.max(10, Math.min(100, Math.round(Number(input.alertThreshold) || 80)));
  const safeMonth =
    input.month === 'monthly' || /^\d{4}-\d{2}$/.test(input.month)
      ? input.month
      : 'monthly';

  try {
    await setDoc(doc(db, 'users', uid, 'budgets', budgetId), {
      userId: uid,
      categoryId: sanitizeId(input.categoryId),
      categoryName: clampString(input.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'General',
      month: safeMonth,
      limitAmount: Number(safeLimit.toFixed(2)),
      alertThreshold: safeThreshold,
      notes: clampString(input.notes, LIMITS.BUDGET_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return budgetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBudget(
  uid: string,
  budgetId: string,
  input: BudgetInput
): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  const safeLimit = Math.max(1, Math.min(LIMITS.AMOUNT_MAX, Number(input.limitAmount)));
  const safeThreshold = Math.max(10, Math.min(100, Math.round(Number(input.alertThreshold) || 80)));
  const safeMonth =
    input.month === 'monthly' || /^\d{4}-\d{2}$/.test(input.month)
      ? input.month
      : 'monthly';

  try {
    await updateDoc(doc(db, 'users', uid, 'budgets', budgetId), {
      categoryId: sanitizeId(input.categoryId),
      categoryName: clampString(input.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'General',
      month: safeMonth,
      limitAmount: Number(safeLimit.toFixed(2)),
      alertThreshold: safeThreshold,
      notes: clampString(input.notes, LIMITS.BUDGET_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBudget(uid: string, budgetId: string): Promise<void> {
  const path = `users/${uid}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTag(
  uid: string,
  input: { name: string; color: AccentColor; description: string }
): Promise<string> {
  const tagId = generateDocId('tag');
  const path = `users/${uid}/tags/${tagId}`;
  const safeName = clampString(input.name.replace(/^#+/, ''), LIMITS.TAG_NAME_MAX);
  if (!safeName) throw new Error('El nombre de la etiqueta es obligatorio.');

  try {
    await setDoc(doc(db, 'users', uid, 'tags', tagId), {
      userId: uid,
      name: safeName,
      color: input.color,
      description: clampString(input.description, LIMITS.TAG_DESC_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return tagId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTag(
  uid: string,
  tagId: string,
  input: { name: string; color: AccentColor; description: string }
): Promise<void> {
  const path = `users/${uid}/tags/${tagId}`;
  const safeName = clampString(input.name.replace(/^#+/, ''), LIMITS.TAG_NAME_MAX);
  try {
    await updateDoc(doc(db, 'users', uid, 'tags', tagId), {
      name: safeName || 'Etiqueta',
      color: input.color,
      description: clampString(input.description, LIMITS.TAG_DESC_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTag(uid: string, tagId: string): Promise<void> {
  const path = `users/${uid}/tags/${tagId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tags', tagId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCategory(
  uid: string,
  input: { name: string; type: TransactionType; color: AccentColor }
): Promise<CategoryItem> {
  const catId = generateDocId('cat');
  const path = `users/${uid}/categories/${catId}`;
  const safeName = clampString(input.name, 48);
  if (!safeName) throw new Error('El nombre de la categoría es obligatorio.');

  try {
    await setDoc(doc(db, 'users', uid, 'categories', catId), {
      userId: uid,
      name: safeName,
      type: input.type,
      color: input.color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: catId,
      userId: uid,
      name: safeName,
      type: input.type,
      color: input.color,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCategory(uid: string, categoryId: string): Promise<void> {
  const path = `users/${uid}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleData(uid: string): Promise<void> {
  const path = `users/${uid}/transactions`;
  const month = getCurrentMonthISO();
  const makeDate = (day: number) => `${month}-${String(Math.min(day, 28)).padStart(2, '0')}`;

  try {
    const batch = writeBatch(db);

    const sampleTxs: TransactionInput[] = [
      {
        type: 'income',
        date: makeDate(1),
        amount: 4800,
        concept: 'Sueldo mensual empresa',
        categoryId: 'cat_salario',
        categoryName: 'Salario / Sueldo',
        paymentMethod: 'sip',
        tags: ['Fijo', 'Trabajo'],
        notes: 'Abono mensual por transferencia interbancaria.',
        referenceCode: 'SIP-20261101',
        status: 'confirmed',
        isRecurring: true,
      },
      {
        type: 'expense',
        date: makeDate(2),
        amount: 1450,
        concept: 'Alquiler departamento',
        categoryId: 'cat_vivienda',
        categoryName: 'Vivienda y Alquiler',
        paymentMethod: 'sip',
        tags: ['Fijo', 'Recurrente'],
        notes: 'Pago del periodo mensual. Comprobante guardado.',
        referenceCode: 'OP-884120',
        status: 'confirmed',
        isRecurring: true,
      },
      {
        type: 'expense',
        date: makeDate(4),
        amount: 248.5,
        concept: 'Supermercado Wong',
        categoryId: 'cat_alimentacion',
        categoryName: 'Alimentación',
        paymentMethod: 'tarjeta_debito',
        tags: ['Necesario', 'Familia'],
        notes: 'Compras de despensa semanal y frutas.',
        referenceCode: 'POS-49201',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        type: 'expense',
        date: makeDate(7),
        amount: 149.9,
        concept: 'Internet fibra y telefonía',
        categoryId: 'cat_servicios',
        categoryName: 'Servicios (Luz, Agua, Internet)',
        paymentMethod: 'yape',
        tags: ['Fijo', 'Recurrente'],
        notes: 'Pago de servicio mensual sin comisión.',
        referenceCode: 'YAPE-77319',
        status: 'confirmed',
        isRecurring: true,
      },
      {
        type: 'income',
        date: makeDate(10),
        amount: 950,
        concept: 'Consultoría diseño de reporte',
        categoryId: 'cat_freelance',
        categoryName: 'Honorarios / Freelance',
        paymentMethod: 'plin',
        tags: ['Trabajo', 'Variable'],
        notes: 'Recibo por honorarios emitido. Pago completado vía Plin.',
        referenceCode: 'PLIN-30192',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        type: 'expense',
        date: makeDate(12),
        amount: 86,
        concept: 'Almuerzo con equipo',
        categoryId: 'cat_alimentacion',
        categoryName: 'Alimentación',
        paymentMethod: 'yape',
        tags: ['Variable', 'Compartido'],
        notes: 'Gasto compartido entre 2 personas.',
        referenceCode: 'YAPE-91204',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        type: 'expense',
        date: makeDate(15),
        amount: 120,
        concept: 'Movilidad y combustible',
        categoryId: 'cat_transporte',
        categoryName: 'Transporte y Movilidad',
        paymentMethod: 'efectivo',
        tags: ['Variable'],
        notes: 'Recarga y pasajes de la quincena.',
        referenceCode: '',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        type: 'expense',
        date: makeDate(19),
        amount: 310,
        concept: 'Curso de finanzas y libros',
        categoryId: 'cat_educacion',
        categoryName: 'Educación y Cursos',
        paymentMethod: 'tarjeta_credito',
        tags: ['Ahorro', 'Trabajo'],
        notes: 'Cuota 1/3 sin intereses con tarjeta de crédito.',
        referenceCode: 'TC-55102',
        status: 'confirmed',
        isRecurring: false,
      },
    ];

    for (const tx of sampleTxs) {
      const txId = generateDocId('tx');
      batch.set(doc(db, 'users', uid, 'transactions', txId), {
        userId: uid,
        ...tx,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleBudgets: BudgetInput[] = [
      {
        categoryId: 'global',
        categoryName: 'Presupuesto Global Mensual',
        month: 'monthly',
        limitAmount: 3500,
        alertThreshold: 80,
        notes: 'Tope general para mantener al menos 30% de ahorro mensual.',
      },
      {
        categoryId: 'cat_alimentacion',
        categoryName: 'Alimentación',
        month: 'monthly',
        limitAmount: 900,
        alertThreshold: 80,
        notes: 'Supermercado, mercados y restaurantes.',
      },
      {
        categoryId: 'cat_entretenimiento',
        categoryName: 'Entretenimiento y Ocio',
        month: 'monthly',
        limitAmount: 400,
        alertThreshold: 75,
        notes: 'Salidas, cine y suscripciones.',
      },
    ];

    for (const b of sampleBudgets) {
      const bId = generateDocId('bgt');
      batch.set(doc(db, 'users', uid, 'budgets', bId), {
        userId: uid,
        ...b,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleTags: { name: string; color: AccentColor; description: string }[] = [
      { name: 'Fijo', color: 'slate', description: 'Compromisos mensuales inevitables.' },
      { name: 'Variable', color: 'amber', description: 'Gastos flexibles del día a día.' },
      { name: 'Trabajo', color: 'indigo', description: 'Movimientos vinculados a actividad laboral.' },
      { name: 'Compartido', color: 'teal', description: 'Gastos divididos con familia o amigos.' },
    ];

    for (const t of sampleTags) {
      const tId = generateDocId('tag');
      batch.set(doc(db, 'users', uid, 'tags', tId), {
        userId: uid,
        ...t,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
