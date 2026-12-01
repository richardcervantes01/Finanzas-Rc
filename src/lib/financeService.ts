import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  createIsolatedSecondaryAuth,
  db,
  disposeSecondaryApp,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { isInternalUsernameEmail, normalizeLoginIdentifier } from './authIdentifier';
import {
  AccentColor,
  ApprovalStatus,
  Budget,
  CategoryItem,
  CurrencyCode,
  LIMITS,
  PaymentMethod,
  Period,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
  UserRole,
  generateDocId,
  getCurrentMonthISO,
  getMonthDateRange,
  getTodayISO,
  sanitizeId,
} from '../types/finance';

const PRIMARY_ADMIN_EMAIL = 'richardcervantes01@gmail.com';

function clampString(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

function sanitizeOptionalId(raw?: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned;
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

async function resolveBootstrapAdminUid(user: User): Promise<string | null> {
  const ref = doc(db, 'appConfig', 'adminBootstrap');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as { adminUid?: string };
      return data.adminUid || null;
    }
    // First authenticated user claims the immutable admin bootstrap lock
    await setDoc(ref, {
      adminUid: user.uid,
      createdAt: serverTimestamp(),
    });
    return user.uid;
  } catch {
    // If another user claimed it concurrently, try reading again
    try {
      const retry = await getDoc(ref);
      if (retry.exists()) {
        const data = retry.data() as { adminUid?: string };
        return data.adminUid || null;
      }
    } catch {
      // ignore
    }
    return null;
  }
}

let pendingRegistrationDisplayName = '';
const inFlightProfileEnsures = new Map<string, Promise<UserProfile>>();

export function setPendingRegistrationDisplayName(name: string): void {
  pendingRegistrationDisplayName = clampString(name, LIMITS.DISPLAY_NAME_MAX);
}

function consumePendingRegistrationDisplayName(): string {
  const val = pendingRegistrationDisplayName;
  pendingRegistrationDisplayName = '';
  return val;
}

export function ensureUserProfile(user: User): Promise<UserProfile> {
  const existingPromise = inFlightProfileEnsures.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<UserProfile> => {
    const path = `users/${user.uid}`;
    const ref = doc(db, 'users', user.uid);
    const pendingName = consumePendingRegistrationDisplayName();
    try {
      const bootstrapAdminUid = await resolveBootstrapAdminUid(user);
      const isPrimaryEmail = (user.email || '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
      const isBootstrapAdmin = isPrimaryEmail || bootstrapAdminUid === user.uid;

      const snap = await getDoc(ref);
      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        // One-time migration for legacy profiles created before role/approvalStatus existed
        if (!existing.role || !existing.approvalStatus) {
          const nextRole: UserRole = isBootstrapAdmin ? 'admin' : 'user';
          const nextStatus: ApprovalStatus = isBootstrapAdmin ? 'approved' : 'pending';
          const nextApprovedBy = isBootstrapAdmin ? user.uid : '';
          await updateDoc(ref, {
            role: nextRole,
            approvalStatus: nextStatus,
            approvedBy: nextApprovedBy,
            updatedAt: serverTimestamp(),
          });
          return {
            ...existing,
            role: nextRole,
            approvalStatus: nextStatus,
            approvedBy: nextApprovedBy,
          };
        }
        return existing;
      }

      const fallbackName =
        pendingName ||
        clampString(user.displayName || '', LIMITS.DISPLAY_NAME_MAX) ||
        clampString((user.email || 'Usuario').split('@')[0], LIMITS.DISPLAY_NAME_MAX) ||
        'Usuario';
      const email = clampString(user.email || 'usuario@local.app', 160);
      const role: UserRole = isBootstrapAdmin ? 'admin' : 'user';
      const approvalStatus: ApprovalStatus = isBootstrapAdmin ? 'approved' : 'pending';
      const approvedBy = isBootstrapAdmin ? user.uid : '';

      const payload = {
        uid: user.uid,
        displayName: fallbackName,
        email,
        currency: 'PEN' as CurrencyCode,
        monthlyIncomeGoal: 0,
        role,
        approvalStatus,
        approvedBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(ref, payload);
      } catch (writeErr) {
        // Handle concurrent create race: if another tab/effect created the doc milliseconds earlier, read and return it
        const retrySnap = await getDoc(ref).catch(() => null);
        if (retrySnap && retrySnap.exists()) {
          return retrySnap.data() as UserProfile;
        }
        throw writeErr;
      }

      return {
        uid: user.uid,
        displayName: fallbackName,
        email,
        currency: 'PEN',
        monthlyIncomeGoal: 0,
        role,
        approvalStatus,
        approvedBy,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })().finally(() => {
    inFlightProfileEnsures.delete(user.uid);
  });

  inFlightProfileEnsures.set(user.uid, run);
  return run;
}

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
) {
  const path = 'users';
  return onSnapshot(
    collection(db, 'users'),
    (snap) => {
      const list: UserProfile[] = snap.docs.map((d) => {
        const data = d.data() as UserProfile;
        return {
          ...data,
          uid: data.uid || d.id,
          role: data.role || 'user',
          approvalStatus: data.approvalStatus || 'pending',
          approvedBy: data.approvedBy || '',
        };
      });
      const orderRank: Record<ApprovalStatus, number> = {
        pending: 0,
        approved: 1,
        rejected: 2,
      };
      list.sort((a, b) => {
        const rankDiff =
          orderRank[a.approvalStatus || 'pending'] - orderRank[b.approvalStatus || 'pending'];
        if (rankDiff !== 0) return rankDiff;
        const aMs = a.createdAt?.toMillis?.() ?? 0;
        const bMs = b.createdAt?.toMillis?.() ?? 0;
        return bMs - aMs;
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

export async function setUserApprovalStatus(
  adminUid: string,
  targetUid: string,
  approvalStatus: ApprovalStatus,
  role: UserRole = 'user'
): Promise<void> {
  const path = `users/${targetUid}`;
  const ref = doc(db, 'users', targetUid);
  try {
    await updateDoc(ref, {
      approvalStatus,
      role,
      approvedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserProfileDoc(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'users', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface AdminCreateUserInput {
  displayName: string;
  email: string;
  password: string;
  currency: CurrencyCode;
  autoApprove: boolean;
  role: UserRole;
}

function mapAdminAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Ese usuario o correo ya tiene una cuenta registrada en Firebase.';
    case 'auth/invalid-email':
      return 'Ingresa un usuario o correo electrónico válido.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/operation-not-allowed':
      return 'El ingreso con correo y contraseña aún no está activado en Firebase Console.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet para conectar con Firebase.';
    case 'auth/too-many-requests':
      return 'Demasiadas solicitudes seguidas. Espera unos minutos e intenta de nuevo.';
    default:
      return err instanceof Error ? err.message : 'No se pudo completar la operación en Firebase.';
  }
}

export async function adminCreateFirebaseUser(
  adminUid: string,
  input: AdminCreateUserInput
): Promise<UserProfile> {
  const safeName = clampString(input.displayName, LIMITS.DISPLAY_NAME_MAX);
  if (!safeName) {
    throw new Error('Ingresa el nombre de la persona.');
  }
  const { authEmail } = normalizeLoginIdentifier(input.email);
  if ((input.password || '').length < 6) {
    throw new Error('La contraseña debe tener al menos 6 caracteres.');
  }

  const activeAdminUid = auth.currentUser?.uid || adminUid;
  if (!activeAdminUid) {
    throw new Error('Tu sesión de administrador no está activa. Vuelve a iniciar sesión e intenta de nuevo.');
  }

  const { secondaryApp, secondaryAuth } = createIsolatedSecondaryAuth();
  let createdUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, authEmail, input.password);
    createdUid = cred.user.uid;
    await updateProfile(cred.user, { displayName: safeName }).catch(() => {
      // Display name is also persisted in Firestore below
    });
  } catch (err) {
    throw new Error(mapAdminAuthError(err));
  } finally {
    await disposeSecondaryApp(secondaryApp);
  }

  const path = `users/${createdUid}`;
  const approvalStatus: ApprovalStatus = input.autoApprove ? 'approved' : 'pending';
  const role: UserRole = input.role === 'admin' ? 'admin' : 'user';

  try {
    await setDoc(doc(db, 'users', createdUid), {
      uid: createdUid,
      displayName: safeName,
      email: authEmail,
      currency: input.currency || 'PEN',
      monthlyIncomeGoal: 0,
      role,
      approvalStatus,
      approvedBy: activeAdminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: createdUid,
      displayName: safeName,
      email: authEmail,
      currency: input.currency || 'PEN',
      monthlyIncomeGoal: 0,
      role,
      approvalStatus,
      approvedBy: activeAdminUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function adminSendPasswordReset(email: string): Promise<void> {
  const cleanEmail = clampString(email, 160).toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Correo electrónico no válido.');
  }
  if (isInternalUsernameEmail(cleanEmail)) {
    throw new Error(
      'Esta cuenta fue creada con usuario corto (sin correo real), por lo que no puede recibir correos de restablecimiento. El usuario puede cambiar su contraseña desde Ajustes al iniciar sesión.'
    );
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    throw new Error(mapAdminAuthError(err));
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

export function subscribePeriods(
  uid: string,
  onData: (items: Period[]) => void,
  onError?: (err: Error) => void
) {
  const path = `users/${uid}/periods`;
  const q = query(collection(db, 'users', uid, 'periods'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: Period[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Period, 'id'>),
      }));
      list.sort((a, b) => b.startDate.localeCompare(a.startDate));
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
      const list: Transaction[] = snap.docs.map((d) => {
        const raw = d.data() as Partial<Omit<Transaction, 'id'>>;
        return {
          id: d.id,
          userId: raw.userId || uid,
          periodId: raw.periodId || '',
          budgetId: raw.budgetId || '',
          budgetName: raw.budgetName || '',
          type: raw.type || 'expense',
          date: raw.date || getTodayISO(),
          amount: Number(raw.amount) || 0,
          concept: raw.concept || 'Movimiento',
          categoryId: raw.categoryId || 'cat_otros_gastos',
          categoryName: raw.categoryName || 'Otros',
          paymentMethod: raw.paymentMethod || 'yape',
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          notes: raw.notes || '',
          referenceCode: raw.referenceCode || '',
          status: raw.status || 'confirmed',
          isRecurring: Boolean(raw.isRecurring),
          createdAt: raw.createdAt,
          updatedAt: raw.updatedAt,
        };
      });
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
      const list: Budget[] = snap.docs.map((d) => {
        const raw = d.data() as Partial<Omit<Budget, 'id'>>;
        return {
          id: d.id,
          userId: raw.userId || uid,
          periodId: raw.periodId || 'all',
          categoryId: raw.categoryId || 'global',
          categoryName: raw.categoryName || 'Presupuesto',
          month: raw.month || 'monthly',
          limitAmount: Number(raw.limitAmount) || 0,
          alertThreshold: Number(raw.alertThreshold) || 80,
          color: (raw.color as AccentColor) || 'emerald',
          notes: raw.notes || '',
          createdAt: raw.createdAt,
          updatedAt: raw.updatedAt,
        };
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

export interface PeriodInput {
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  notes: string;
}

export async function createPeriod(uid: string, input: PeriodInput): Promise<string> {
  const periodId = generateDocId('per');
  const path = `users/${uid}/periods/${periodId}`;
  const safeName = clampString(input.name, LIMITS.PERIOD_NAME_MAX) || 'Periodo financiero';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) {
    throw new Error('Selecciona fechas válidas de inicio y fin.');
  }
  if (input.endDate < input.startDate) {
    throw new Error('La fecha de fin debe ser igual o posterior a la fecha de inicio.');
  }

  try {
    const batch = writeBatch(db);
    if (input.isActive) {
      const existingSnap = await getDocs(
        query(collection(db, 'users', uid, 'periods'), where('userId', '==', uid))
      );
      existingSnap.docs.forEach((d) => {
        if (d.data().isActive) {
          batch.update(d.ref, { isActive: false, updatedAt: serverTimestamp() });
        }
      });
    }
    batch.set(doc(db, 'users', uid, 'periods', periodId), {
      userId: uid,
      name: safeName,
      startDate: input.startDate,
      endDate: input.endDate,
      isActive: Boolean(input.isActive),
      notes: clampString(input.notes, LIMITS.BUDGET_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return periodId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePeriod(
  uid: string,
  periodId: string,
  input: PeriodInput
): Promise<void> {
  const path = `users/${uid}/periods/${periodId}`;
  const safeName = clampString(input.name, LIMITS.PERIOD_NAME_MAX) || 'Periodo financiero';
  if (input.endDate < input.startDate) {
    throw new Error('La fecha de fin debe ser igual o posterior a la fecha de inicio.');
  }
  try {
    const batch = writeBatch(db);
    if (input.isActive) {
      const existingSnap = await getDocs(
        query(collection(db, 'users', uid, 'periods'), where('userId', '==', uid))
      );
      existingSnap.docs.forEach((d) => {
        if (d.id !== periodId && d.data().isActive) {
          batch.update(d.ref, { isActive: false, updatedAt: serverTimestamp() });
        }
      });
    }
    batch.update(doc(db, 'users', uid, 'periods', periodId), {
      name: safeName,
      startDate: input.startDate,
      endDate: input.endDate,
      isActive: Boolean(input.isActive),
      notes: clampString(input.notes, LIMITS.BUDGET_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setActivePeriod(uid: string, periodId: string): Promise<void> {
  const path = `users/${uid}/periods/${periodId}`;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'users', uid, 'periods'), where('userId', '==', uid))
    );
    const batch = writeBatch(db);
    existingSnap.docs.forEach((d) => {
      batch.update(d.ref, { isActive: d.id === periodId, updatedAt: serverTimestamp() });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePeriod(uid: string, periodId: string): Promise<void> {
  const path = `users/${uid}/periods/${periodId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'periods', periodId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface TransactionInput {
  periodId: string;
  budgetId: string;
  budgetName: string;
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
  receiptPhoto?: string;
}

export async function createTransaction(uid: string, input: TransactionInput): Promise<string> {
  const txId = generateDocId('tx');
  const path = `users/${uid}/transactions/${txId}`;
  const safeAmount = Math.max(0.01, Math.min(LIMITS.AMOUNT_MAX, Number(input.amount)));
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayISO();

  try {
    await setDoc(doc(db, 'users', uid, 'transactions', txId), {
      userId: uid,
      periodId: sanitizeOptionalId(input.periodId),
      budgetId: sanitizeOptionalId(input.budgetId),
      budgetName: clampString(input.budgetName, LIMITS.CATEGORY_NAME_MAX),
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
      periodId: sanitizeOptionalId(input.periodId),
      budgetId: sanitizeOptionalId(input.budgetId),
      budgetName: clampString(input.budgetName, LIMITS.CATEGORY_NAME_MAX),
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
  periodId: string;
  categoryId: string;
  categoryName: string;
  month: string;
  limitAmount: number;
  alertThreshold: number;
  color: AccentColor;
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
      periodId: sanitizeId(input.periodId || 'all'),
      categoryId: sanitizeId(input.categoryId),
      categoryName: clampString(input.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'Presupuesto',
      month: safeMonth,
      limitAmount: Number(safeLimit.toFixed(2)),
      alertThreshold: safeThreshold,
      color: input.color || 'emerald',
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
      periodId: sanitizeId(input.periodId || 'all'),
      categoryId: sanitizeId(input.categoryId),
      categoryName: clampString(input.categoryName, LIMITS.CATEGORY_NAME_MAX) || 'Presupuesto',
      month: safeMonth,
      limitAmount: Number(safeLimit.toFixed(2)),
      alertThreshold: safeThreshold,
      color: input.color || 'emerald',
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

export async function seedSampleData(uid: string, existingPeriodId?: string): Promise<void> {
  const path = `users/${uid}/transactions`;
  const month = getCurrentMonthISO();
  const range = getMonthDateRange(month);
  const makeDate = (day: number) => `${month}-${String(Math.min(day, 28)).padStart(2, '0')}`;

  try {
    const batch = writeBatch(db);
    let periodId = existingPeriodId || '';
    if (!periodId) {
      periodId = generateDocId('per');
      batch.set(doc(db, 'users', uid, 'periods', periodId), {
        userId: uid,
        name: range.label,
        startDate: range.startDate,
        endDate: range.endDate,
        isActive: true,
        notes: 'Periodo mensual de ejemplo.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const bgtViviendaId = generateDocId('bgt');
    const bgtAlimId = generateDocId('bgt');
    const bgtServId = generateDocId('bgt');
    const bgtTransId = generateDocId('bgt');

    const sampleBudgets: { id: string; data: BudgetInput }[] = [
      {
        id: bgtViviendaId,
        data: {
          periodId,
          categoryId: 'cat_vivienda',
          categoryName: 'Vivienda y Alquiler',
          month,
          limitAmount: 1500,
          alertThreshold: 85,
          color: 'slate',
          notes: 'Alquiler y mantenimiento del departamento.',
        },
      },
      {
        id: bgtAlimId,
        data: {
          periodId,
          categoryId: 'cat_alimentacion',
          categoryName: 'Alimentación',
          month,
          limitAmount: 900,
          alertThreshold: 80,
          color: 'emerald',
          notes: 'Supermercado, mercados y almuerzos.',
        },
      },
      {
        id: bgtServId,
        data: {
          periodId,
          categoryId: 'cat_servicios',
          categoryName: 'Servicios y Hogar',
          month,
          limitAmount: 350,
          alertThreshold: 80,
          color: 'sky',
          notes: 'Luz, agua, internet y telefonía.',
        },
      },
      {
        id: bgtTransId,
        data: {
          periodId,
          categoryId: 'cat_transporte',
          categoryName: 'Transporte y Otros',
          month,
          limitAmount: 500,
          alertThreshold: 75,
          color: 'indigo',
          notes: 'Movilidad, combustible y gastos variables.',
        },
      },
    ];

    for (const b of sampleBudgets) {
      batch.set(doc(db, 'users', uid, 'budgets', b.id), {
        userId: uid,
        ...b.data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const sampleTxs: TransactionInput[] = [
      {
        periodId,
        budgetId: '',
        budgetName: '',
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
        periodId,
        budgetId: bgtViviendaId,
        budgetName: 'Vivienda y Alquiler',
        type: 'expense',
        date: makeDate(2),
        amount: 1450,
        concept: 'Alquiler departamento',
        categoryId: 'cat_vivienda',
        categoryName: 'Vivienda y Alquiler',
        paymentMethod: 'sip',
        tags: ['Vivienda y Alquiler', 'Fijo'],
        notes: 'Pago del periodo mensual. Comprobante guardado.',
        referenceCode: 'OP-884120',
        status: 'confirmed',
        isRecurring: true,
      },
      {
        periodId,
        budgetId: bgtAlimId,
        budgetName: 'Alimentación',
        type: 'expense',
        date: makeDate(4),
        amount: 248.5,
        concept: 'Supermercado Wong',
        categoryId: 'cat_alimentacion',
        categoryName: 'Alimentación',
        paymentMethod: 'tarjeta_debito',
        tags: ['Alimentación', 'Familia'],
        notes: 'Compras de despensa semanal y frutas.',
        referenceCode: 'POS-49201',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        periodId,
        budgetId: bgtServId,
        budgetName: 'Servicios y Hogar',
        type: 'expense',
        date: makeDate(7),
        amount: 149.9,
        concept: 'Internet fibra y telefonía',
        categoryId: 'cat_servicios',
        categoryName: 'Servicios (Luz, Agua, Internet)',
        paymentMethod: 'yape',
        tags: ['Servicios y Hogar', 'Fijo'],
        notes: 'Pago de servicio mensual sin comisión.',
        referenceCode: 'YAPE-77319',
        status: 'confirmed',
        isRecurring: true,
      },
      {
        periodId,
        budgetId: '',
        budgetName: '',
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
        periodId,
        budgetId: bgtAlimId,
        budgetName: 'Alimentación',
        type: 'expense',
        date: makeDate(12),
        amount: 86,
        concept: 'Almuerzo con equipo',
        categoryId: 'cat_alimentacion',
        categoryName: 'Alimentación',
        paymentMethod: 'yape',
        tags: ['Alimentación', 'Compartido'],
        notes: 'Gasto compartido entre 2 personas.',
        referenceCode: 'YAPE-91204',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        periodId,
        budgetId: bgtTransId,
        budgetName: 'Transporte y Otros',
        type: 'expense',
        date: makeDate(15),
        amount: 120,
        concept: 'Movilidad y combustible',
        categoryId: 'cat_transporte',
        categoryName: 'Transporte y Movilidad',
        paymentMethod: 'efectivo',
        tags: ['Transporte y Otros', 'Variable'],
        notes: 'Recarga y pasajes de la quincena.',
        referenceCode: '',
        status: 'confirmed',
        isRecurring: false,
      },
      {
        periodId,
        budgetId: bgtAlimId,
        budgetName: 'Alimentación',
        type: 'expense',
        date: makeDate(19),
        amount: 165.5,
        concept: 'Mercado semanal y verduras',
        categoryId: 'cat_alimentacion',
        categoryName: 'Alimentación',
        paymentMethod: 'plin',
        tags: ['Alimentación', 'Familia'],
        notes: 'Reposición de frutas, verduras y abarrotes.',
        referenceCode: 'PLIN-55102',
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
