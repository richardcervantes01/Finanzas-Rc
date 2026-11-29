import type {
  AccentColor,
  Budget,
  CategoryItem,
  CurrencyCode,
  Period,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
} from '../types/finance';
import {
  LIMITS,
  generateDocId,
  getCurrentMonthISO,
  getMonthDateRange,
  getTodayISO,
  sanitizeId,
  sanitizeReceiptPhoto,
} from '../types/finance';
import type { BudgetInput, PeriodInput, TransactionInput } from './financeService';

// Session token & active user held strictly in JS memory (never in localStorage/sessionStorage)
let inMemoryToken: string | null = null;
let backendAvailable: boolean | null = null;
let staticActiveUid: string | null = null;

export function setLocalAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getLocalAuthToken(): string | null {
  return inMemoryToken;
}

export interface LocalAuthStatus {
  adminUsername: string;
  adminClaimed: boolean;
  envConfigured: boolean;
  storageMode: 'server' | 'browser';
}

export interface LocalUser extends UserProfile {
  username: string;
  reportName: string;
  isAdmin: boolean;
  isActive: boolean;
  createdAtISO?: string;
}

export interface ManagedUserAccount {
  uid: string;
  username: string;
  displayName: string;
  reportName: string;
  email: string;
  currency: CurrencyCode;
  monthlyIncomeGoal: number;
  isAdmin: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface LocalWorkspaceData {
  profile: LocalUser;
  periods: Period[];
  transactions: Transaction[];
  budgets: Budget[];
  tags: TagItem[];
  categories: CategoryItem[];
}

// --- Static-Hosting Fallback (GitHub Pages) using IndexedDB + Web Crypto PBKDF2 ---
interface StoredLocalAccount {
  uid: string;
  username: string;
  displayName: string;
  reportName?: string;
  email: string;
  passwordHashHex: string;
  saltHex: string;
  isAdmin: boolean;
  isActive?: boolean;
  createdAtISO?: string;
  currency: CurrencyCode;
  monthlyIncomeGoal: number;
  periods?: Period[];
  transactions: Transaction[];
  budgets: Budget[];
  tags: TagItem[];
  categories: CategoryItem[];
}

const IDB_NAME = 'caudal_private_vault_v1';
const IDB_STORE = 'accounts';
const STATIC_ADMIN_UID = 'local_admin';
const STATIC_ADMIN_USERNAME = 'admin';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('El navegador no permite almacenamiento IndexedDB en este contexto.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir el almacenamiento local.'));
  });
}

async function idbGetAllAccounts(): Promise<StoredLocalAccount[]> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve((req.result as StoredLocalAccount[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAccount(uid: string): Promise<StoredLocalAccount | null> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(uid);
    req.onsuccess = () => resolve((req.result as StoredLocalAccount) || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutAccount(account: StoredLocalAccount): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(account);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDeleteAccount(uid: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(uid);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashPasswordBrowser(
  password: string,
  saltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
  if (!crypto?.subtle) {
    throw new Error('Tu navegador requiere HTTPS para cifrar contraseñas localmente.');
  }
  const saltBytes = saltHex
    ? hexToBytes(saltHex)
    : crypto.getRandomValues(new Uint8Array(16));
  const usedSaltHex = saltHex || bytesToHex(saltBytes);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return { hashHex: bytesToHex(new Uint8Array(derived)), saltHex: usedSaltHex };
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function accountToManagedSummary(acc: StoredLocalAccount): ManagedUserAccount {
  return {
    uid: acc.uid,
    username: acc.username,
    displayName: acc.displayName,
    reportName: (acc.reportName || '').trim() || `Reporte financiero — ${acc.displayName}`,
    email: acc.email,
    currency: acc.currency || 'PEN',
    monthlyIncomeGoal: acc.monthlyIncomeGoal || 0,
    isAdmin: Boolean(acc.isAdmin),
    isActive: acc.isActive !== false,
    createdAt: acc.createdAtISO || new Date().toISOString(),
  };
}

function accountToWorkspace(acc: StoredLocalAccount): LocalWorkspaceData {
  const profile: LocalUser = {
    uid: acc.uid,
    username: acc.username,
    displayName: acc.displayName,
    reportName: (acc.reportName || '').trim() || `Reporte financiero — ${acc.displayName}`,
    email: acc.email,
    currency: acc.currency,
    monthlyIncomeGoal: acc.monthlyIncomeGoal,
    isAdmin: acc.isAdmin,
    isActive: acc.isActive !== false,
    createdAtISO: acc.createdAtISO,
  };
  const normalizedTxs: Transaction[] = [...(acc.transactions || [])]
    .map((t) => ({
      ...t,
      periodId: t.periodId || '',
      budgetId: t.budgetId || '',
      budgetName: t.budgetName || '',
      receiptPhoto: sanitizeReceiptPhoto(t.receiptPhoto),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const normalizedBudgets: Budget[] = [...(acc.budgets || [])].map((b) => ({
    ...b,
    periodId: b.periodId || 'all',
    color: b.color || 'emerald',
  }));

  const sortedPeriods: Period[] = [...(acc.periods || [])].sort((a, b) =>
    b.startDate.localeCompare(a.startDate)
  );

  return {
    profile,
    periods: sortedPeriods,
    transactions: normalizedTxs,
    budgets: normalizedBudgets,
    tags: [...(acc.tags || [])].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    categories: [...(acc.categories || [])].sort((a, b) => a.name.localeCompare(b.name, 'es')),
  };
}

async function requireStaticAccount(): Promise<StoredLocalAccount> {
  if (!staticActiveUid) {
    throw new Error('Sesión no iniciada.');
  }
  const acc = await idbGetAccount(staticActiveUid);
  if (!acc) {
    throw new Error('Cuenta no encontrada en este navegador.');
  }
  if (!acc.isAdmin && acc.isActive === false) {
    throw new Error('Tu cuenta está desactivada. Comunícate con el administrador.');
  }
  if (!acc.periods) acc.periods = [];
  return acc;
}

async function requireStaticAdmin(): Promise<StoredLocalAccount> {
  const acc = await requireStaticAccount();
  if (!acc.isAdmin) {
    throw new Error('Acceso denegado. Solo el administrador puede gestionar usuarios.');
  }
  return acc;
}

function sanitizeTagsClient(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().replace(/^#+/, '').slice(0, LIMITS.TAG_NAME_MAX);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
    if (out.length >= LIMITS.TAGS_MAX_COUNT) break;
  }
  return out;
}

function sanitizeOptionalId(raw?: string): string {
  return (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

// --- Express Server API Request Helper ---
async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (inMemoryToken) {
    headers['X-Session-Token'] = inMemoryToken;
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('Servidor API no disponible en alojamiento estático.') as Error & {
      status?: number;
      isStaticHost?: boolean;
    };
    err.status = res.status;
    err.isStaticHost = true;
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Error de comunicación con el servidor.') as Error & {
      code?: string;
      status?: number;
    };
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

async function isServerBackendAvailable(): Promise<boolean> {
  if (backendAvailable !== null) return backendAvailable;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    backendAvailable = false;
    return false;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
  try {
    const res = await fetch('/api/auth/status', {
      signal: controller?.signal,
    });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      backendAvailable = true;
      return true;
    }
  } catch {
    // Static host (e.g. GitHub Pages)
  } finally {
    if (timer) clearTimeout(timer);
  }
  backendAvailable = false;
  return false;
}

// --- Public Auth & Workspace Operations ---
export async function fetchAuthStatus(): Promise<LocalAuthStatus> {
  if (await isServerBackendAvailable()) {
    const data = await apiRequest<{
      adminUsername: string;
      adminClaimed: boolean;
      envConfigured: boolean;
    }>('/api/auth/status');
    return { ...data, storageMode: 'server' };
  }

  try {
    const admin = await idbGetAccount(STATIC_ADMIN_UID);
    return {
      adminUsername: STATIC_ADMIN_USERNAME,
      adminClaimed: Boolean(admin),
      envConfigured: false,
      storageMode: 'browser',
    };
  } catch {
    return {
      adminUsername: STATIC_ADMIN_USERNAME,
      adminClaimed: false,
      envConfigured: false,
      storageMode: 'browser',
    };
  }
}

export async function claimAdminAccount(
  password: string,
  displayName?: string
): Promise<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{
      token: string;
      user: LocalUser;
      workspace?: LocalWorkspaceData;
    }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ password, displayName }),
    });
    setLocalAuthToken(res.token);
    return res;
  }

  if (password.length < 4 || password.length > 128) {
    throw new Error('La contraseña debe tener entre 4 y 128 caracteres.');
  }
  const existing = await idbGetAccount(STATIC_ADMIN_UID);
  if (existing) {
    throw new Error('El usuario administrador ya fue activado. Inicia sesión con tu contraseña.');
  }

  const { hashHex, saltHex } = await hashPasswordBrowser(password);
  const safeName = (displayName || '').trim().slice(0, LIMITS.DISPLAY_NAME_MAX) || 'Administrador';
  const account: StoredLocalAccount = {
    uid: STATIC_ADMIN_UID,
    username: STATIC_ADMIN_USERNAME,
    displayName: safeName,
    reportName: `Reporte financiero — ${safeName}`,
    email: 'admin@caudal.local',
    passwordHashHex: hashHex,
    saltHex,
    isAdmin: true,
    isActive: true,
    createdAtISO: new Date().toISOString(),
    currency: 'PEN',
    monthlyIncomeGoal: 0,
    periods: [],
    transactions: [],
    budgets: [],
    tags: [],
    categories: [],
  };
  await idbPutAccount(account);
  staticActiveUid = account.uid;
  const workspace = accountToWorkspace(account);
  return { token: 'browser_session', user: workspace.profile, workspace };
}

export async function loginLocalAccount(
  username: string,
  password: string
): Promise<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{
      token: string;
      user: LocalUser;
      workspace?: LocalWorkspaceData;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setLocalAuthToken(res.token);
    return res;
  }

  const cleanUser = username.trim().toLowerCase();
  const all = await idbGetAllAccounts();
  const found = all.find((a) => a.username === cleanUser || a.email === cleanUser);
  if (!found) {
    if (cleanUser === STATIC_ADMIN_USERNAME) {
      const err = new Error(
        'El usuario «admin» aún no tiene contraseña configurada en este navegador. Actívalo primero en la pestaña «Activar admin».'
      ) as Error & { code?: string };
      err.code = 'ADMIN_NOT_CLAIMED';
      throw err;
    }
    throw new Error('Usuario o contraseña incorrectos.');
  }

  const { hashHex } = await hashPasswordBrowser(password, found.saltHex);
  if (!constantTimeHexEqual(hashHex, found.passwordHashHex)) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  if (!found.isAdmin && found.isActive === false) {
    throw new Error('Esta cuenta se encuentra desactivada. Comunícate con el administrador.');
  }

  staticActiveUid = found.uid;
  const workspace = accountToWorkspace(found);
  return { token: 'browser_session', user: workspace.profile, workspace };
}

// --- Admin User Management (strictly admin-only; never reads another user's financial data) ---
export async function listManagedUsers(): Promise<ManagedUserAccount[]> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ users: ManagedUserAccount[] }>('/api/admin/users');
    return res.users;
  }
  await requireStaticAdmin();
  const all = await idbGetAllAccounts();
  return all
    .map(accountToManagedSummary)
    .sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

export async function createManagedUser(input: {
  displayName: string;
  username: string;
  password: string;
  reportName?: string;
  currency?: CurrencyCode;
}): Promise<ManagedUserAccount> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ user: ManagedUserAccount }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.user;
  }

  await requireStaticAdmin();
  const displayName = input.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX);
  const username = input.username.trim().toLowerCase();
  if (!displayName) {
    throw new Error('Ingresa el nombre de la persona.');
  }
  if (!/^[a-z0-9._@-]{3,40}$/.test(username)) {
    throw new Error(
      'El usuario debe tener entre 3 y 40 caracteres (letras, números, punto, guion o @).'
    );
  }
  if (username === STATIC_ADMIN_USERNAME) {
    throw new Error('El usuario «admin» está reservado para el administrador.');
  }
  if (input.password.length < 4 || input.password.length > 128) {
    throw new Error('La contraseña debe tener entre 4 y 128 caracteres.');
  }

  const all = await idbGetAllAccounts();
  if (all.some((a) => a.username === username)) {
    throw new Error('Ese nombre de usuario ya existe. Elige otro.');
  }

  const { hashHex, saltHex } = await hashPasswordBrowser(input.password);
  const reportName =
    (input.reportName || '').trim().slice(0, 100) || `Reporte financiero — ${displayName}`;
  const account: StoredLocalAccount = {
    uid: generateDocId('usr'),
    username,
    displayName,
    reportName,
    email: username.includes('@') ? username : `${username}@caudal.local`,
    passwordHashHex: hashHex,
    saltHex,
    isAdmin: false,
    isActive: true,
    createdAtISO: new Date().toISOString(),
    currency: input.currency || 'PEN',
    monthlyIncomeGoal: 0,
    periods: [],
    transactions: [],
    budgets: [],
    tags: [],
    categories: [],
  };
  await idbPutAccount(account);
  return accountToManagedSummary(account);
}

export async function updateManagedUser(
  uid: string,
  input: {
    displayName: string;
    reportName: string;
    currency: CurrencyCode;
    isActive: boolean;
  }
): Promise<ManagedUserAccount> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ user: ManagedUserAccount }>(
      `/api/admin/users/${encodeURIComponent(uid)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.user;
  }

  await requireStaticAdmin();
  const target = await idbGetAccount(uid);
  if (!target) {
    throw new Error('Usuario no encontrado.');
  }
  const safeName = input.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX) || target.displayName;
  target.displayName = safeName;
  target.reportName =
    input.reportName.trim().slice(0, 100) || `Reporte financiero — ${safeName}`;
  target.currency = input.currency;
  target.isActive = target.isAdmin ? true : Boolean(input.isActive);
  await idbPutAccount(target);
  return accountToManagedSummary(target);
}

export async function resetManagedUserPassword(uid: string, newPassword: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/admin/users/${encodeURIComponent(uid)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    return;
  }

  await requireStaticAdmin();
  if (newPassword.length < 4 || newPassword.length > 128) {
    throw new Error('La contraseña debe tener entre 4 y 128 caracteres.');
  }
  const target = await idbGetAccount(uid);
  if (!target) {
    throw new Error('Usuario no encontrado.');
  }
  const next = await hashPasswordBrowser(newPassword);
  target.passwordHashHex = next.hashHex;
  target.saltHex = next.saltHex;
  await idbPutAccount(target);
}

export async function deleteManagedUser(uid: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
    });
    return;
  }

  const admin = await requireStaticAdmin();
  if (uid === STATIC_ADMIN_UID || uid === admin.uid) {
    throw new Error('No se puede eliminar la cuenta del administrador.');
  }
  const target = await idbGetAccount(uid);
  if (!target) return;
  if (target.isAdmin) {
    throw new Error('No se puede eliminar una cuenta de administrador.');
  }
  await idbDeleteAccount(uid);
}

export async function logoutLocalAccount(): Promise<void> {
  if (backendAvailable && inMemoryToken) {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
  }
  setLocalAuthToken(null);
  staticActiveUid = null;
}

export async function changeLocalPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return;
  }

  if (newPassword.length < 4 || newPassword.length > 128) {
    throw new Error('La nueva contraseña debe tener entre 4 y 128 caracteres.');
  }
  const acc = await requireStaticAccount();
  const { hashHex } = await hashPasswordBrowser(currentPassword, acc.saltHex);
  if (!constantTimeHexEqual(hashHex, acc.passwordHashHex)) {
    throw new Error('La contraseña actual no es correcta.');
  }
  const next = await hashPasswordBrowser(newPassword);
  acc.passwordHashHex = next.hashHex;
  acc.saltHex = next.saltHex;
  await idbPutAccount(acc);
}

export async function fetchLocalWorkspaceData(): Promise<LocalWorkspaceData> {
  if (await isServerBackendAvailable()) {
    return apiRequest<LocalWorkspaceData>('/api/data');
  }
  const acc = await requireStaticAccount();
  return accountToWorkspace(acc);
}

export async function updateLocalProfile(updates: {
  displayName: string;
  reportName?: string;
  currency: CurrencyCode;
  monthlyIncomeGoal: number;
}): Promise<LocalUser> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ profile: LocalUser }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    return res.profile;
  }
  const acc = await requireStaticAccount();
  const safeName = updates.displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX) || acc.displayName;
  acc.displayName = safeName;
  acc.reportName =
    (updates.reportName || '').trim().slice(0, 100) || `Reporte financiero — ${safeName}`;
  acc.currency = updates.currency;
  acc.monthlyIncomeGoal = Math.max(0, Number(updates.monthlyIncomeGoal) || 0);
  await idbPutAccount(acc);
  return accountToWorkspace(acc).profile;
}

// --- Periods CRUD ---
export async function createLocalPeriod(input: PeriodInput): Promise<Period> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ period: Period }>('/api/periods', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.period;
  }
  if (input.endDate < input.startDate) {
    throw new Error('La fecha de fin debe ser igual o posterior a la fecha de inicio.');
  }
  const acc = await requireStaticAccount();
  const period: Period = {
    id: generateDocId('per'),
    userId: acc.uid,
    name: input.name.trim().slice(0, LIMITS.PERIOD_NAME_MAX) || 'Periodo financiero',
    startDate: input.startDate,
    endDate: input.endDate,
    isActive: Boolean(input.isActive),
    notes: input.notes.trim().slice(0, LIMITS.BUDGET_NOTES_MAX),
  };
  const existing = acc.periods || [];
  acc.periods = [
    period,
    ...existing.map((p) => (period.isActive ? { ...p, isActive: false } : p)),
  ];
  await idbPutAccount(acc);
  return period;
}

export async function updateLocalPeriod(id: string, input: PeriodInput): Promise<Period> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ period: Period }>(`/api/periods/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.period;
  }
  if (input.endDate < input.startDate) {
    throw new Error('La fecha de fin debe ser igual o posterior a la fecha de inicio.');
  }
  const acc = await requireStaticAccount();
  const updated: Period = {
    id,
    userId: acc.uid,
    name: input.name.trim().slice(0, LIMITS.PERIOD_NAME_MAX) || 'Periodo financiero',
    startDate: input.startDate,
    endDate: input.endDate,
    isActive: Boolean(input.isActive),
    notes: input.notes.trim().slice(0, LIMITS.BUDGET_NOTES_MAX),
  };
  acc.periods = (acc.periods || []).map((p) => {
    if (p.id === id) return updated;
    return updated.isActive ? { ...p, isActive: false } : p;
  });
  await idbPutAccount(acc);
  return updated;
}

export async function setActiveLocalPeriod(id: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/periods/${encodeURIComponent(id)}/activate`, {
      method: 'PATCH',
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.periods = (acc.periods || []).map((p) => ({ ...p, isActive: p.id === id }));
  await idbPutAccount(acc);
}

export async function deleteLocalPeriod(id: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/periods/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.periods = (acc.periods || []).filter((p) => p.id !== id);
  await idbPutAccount(acc);
}

// --- Transactions CRUD ---
export async function createLocalTransaction(input: TransactionInput): Promise<Transaction> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ transaction: Transaction }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.transaction;
  }
  const acc = await requireStaticAccount();
  const tx: Transaction = {
    id: generateDocId('tx'),
    userId: acc.uid,
    periodId: sanitizeOptionalId(input.periodId),
    budgetId: sanitizeOptionalId(input.budgetId),
    budgetName: input.budgetName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX),
    type: input.type,
    date: /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayISO(),
    amount: Number(Math.max(0.01, input.amount).toFixed(2)),
    concept: input.concept.trim().slice(0, LIMITS.CONCEPT_MAX) || 'Movimiento',
    categoryId: sanitizeId(input.categoryId),
    categoryName: input.categoryName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX) || 'Otros',
    paymentMethod: input.paymentMethod,
    tags: sanitizeTagsClient(input.tags),
    notes: input.notes.trim().slice(0, LIMITS.NOTES_MAX),
    referenceCode: input.referenceCode.trim().slice(0, LIMITS.REFERENCE_MAX),
    status: input.status,
    isRecurring: Boolean(input.isRecurring),
    receiptPhoto: sanitizeReceiptPhoto(input.receiptPhoto),
  };
  acc.transactions = [tx, ...acc.transactions];
  await idbPutAccount(acc);
  return tx;
}

export async function updateLocalTransaction(
  id: string,
  input: TransactionInput
): Promise<Transaction> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ transaction: Transaction }>(
      `/api/transactions/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.transaction;
  }
  const acc = await requireStaticAccount();
  const updated: Transaction = {
    id,
    userId: acc.uid,
    periodId: sanitizeOptionalId(input.periodId),
    budgetId: sanitizeOptionalId(input.budgetId),
    budgetName: input.budgetName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX),
    type: input.type,
    date: /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : getTodayISO(),
    amount: Number(Math.max(0.01, input.amount).toFixed(2)),
    concept: input.concept.trim().slice(0, LIMITS.CONCEPT_MAX) || 'Movimiento',
    categoryId: sanitizeId(input.categoryId),
    categoryName: input.categoryName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX) || 'Otros',
    paymentMethod: input.paymentMethod,
    tags: sanitizeTagsClient(input.tags),
    notes: input.notes.trim().slice(0, LIMITS.NOTES_MAX),
    referenceCode: input.referenceCode.trim().slice(0, LIMITS.REFERENCE_MAX),
    status: input.status,
    isRecurring: Boolean(input.isRecurring),
    receiptPhoto: sanitizeReceiptPhoto(input.receiptPhoto),
  };
  acc.transactions = acc.transactions.map((t) => (t.id === id ? updated : t));
  await idbPutAccount(acc);
  return updated;
}

export async function toggleLocalTransactionStatus(
  id: string,
  status: TransactionStatus
): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/transactions/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.transactions = acc.transactions.map((t) => (t.id === id ? { ...t, status } : t));
  await idbPutAccount(acc);
}

export async function deleteLocalTransaction(id: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.transactions = acc.transactions.filter((t) => t.id !== id);
  await idbPutAccount(acc);
}

// --- Budgets CRUD ---
export async function createLocalBudget(input: BudgetInput): Promise<Budget> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ budget: Budget }>('/api/budgets', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.budget;
  }
  const acc = await requireStaticAccount();
  const budget: Budget = {
    id: generateDocId('bgt'),
    userId: acc.uid,
    periodId: sanitizeId(input.periodId || 'all'),
    categoryId: sanitizeId(input.categoryId),
    categoryName: input.categoryName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX),
    month: input.month,
    limitAmount: Number(Math.max(1, input.limitAmount).toFixed(2)),
    alertThreshold: Math.max(10, Math.min(100, Math.round(input.alertThreshold || 80))),
    color: input.color || 'emerald',
    notes: input.notes.trim().slice(0, LIMITS.BUDGET_NOTES_MAX),
  };
  acc.budgets = [budget, ...acc.budgets];
  await idbPutAccount(acc);
  return budget;
}

export async function updateLocalBudget(id: string, input: BudgetInput): Promise<Budget> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ budget: Budget }>(`/api/budgets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.budget;
  }
  const acc = await requireStaticAccount();
  const updated: Budget = {
    id,
    userId: acc.uid,
    periodId: sanitizeId(input.periodId || 'all'),
    categoryId: sanitizeId(input.categoryId),
    categoryName: input.categoryName.trim().slice(0, LIMITS.CATEGORY_NAME_MAX),
    month: input.month,
    limitAmount: Number(Math.max(1, input.limitAmount).toFixed(2)),
    alertThreshold: Math.max(10, Math.min(100, Math.round(input.alertThreshold || 80))),
    color: input.color || 'emerald',
    notes: input.notes.trim().slice(0, LIMITS.BUDGET_NOTES_MAX),
  };
  acc.budgets = acc.budgets.map((b) => (b.id === id ? updated : b));
  await idbPutAccount(acc);
  return updated;
}

export async function deleteLocalBudget(id: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/budgets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.budgets = acc.budgets.filter((b) => b.id !== id);
  await idbPutAccount(acc);
}

// --- Tags & Categories CRUD ---
export async function createLocalTag(input: {
  name: string;
  color: AccentColor;
  description: string;
}): Promise<TagItem> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ tag: TagItem }>('/api/tags', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.tag;
  }
  const acc = await requireStaticAccount();
  const tag: TagItem = {
    id: generateDocId('tag'),
    userId: acc.uid,
    name: input.name.trim().replace(/^#+/, '').slice(0, LIMITS.TAG_NAME_MAX),
    color: input.color,
    description: input.description.trim().slice(0, LIMITS.TAG_DESC_MAX),
  };
  acc.tags = [...acc.tags, tag];
  await idbPutAccount(acc);
  return tag;
}

export async function updateLocalTag(
  id: string,
  input: { name: string; color: AccentColor; description: string }
): Promise<TagItem> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ tag: TagItem }>(`/api/tags/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.tag;
  }
  const acc = await requireStaticAccount();
  const updated: TagItem = {
    id,
    userId: acc.uid,
    name: input.name.trim().replace(/^#+/, '').slice(0, LIMITS.TAG_NAME_MAX),
    color: input.color,
    description: input.description.trim().slice(0, LIMITS.TAG_DESC_MAX),
  };
  acc.tags = acc.tags.map((t) => (t.id === id ? updated : t));
  await idbPutAccount(acc);
  return updated;
}

export async function deleteLocalTag(id: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/tags/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.tags = acc.tags.filter((t) => t.id !== id);
  await idbPutAccount(acc);
}

export async function createLocalCategory(input: {
  name: string;
  type: TransactionType;
  color: AccentColor;
}): Promise<CategoryItem> {
  if (await isServerBackendAvailable()) {
    const res = await apiRequest<{ category: CategoryItem }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.category;
  }
  const acc = await requireStaticAccount();
  const cat: CategoryItem = {
    id: generateDocId('cat'),
    userId: acc.uid,
    name: input.name.trim().slice(0, 48),
    type: input.type,
    color: input.color,
  };
  acc.categories = [...acc.categories, cat];
  await idbPutAccount(acc);
  return cat;
}

export async function deleteLocalCategory(id: string): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return;
  }
  const acc = await requireStaticAccount();
  acc.categories = acc.categories.filter((c) => c.id !== id);
  await idbPutAccount(acc);
}

export async function seedLocalSampleData(): Promise<void> {
  if (await isServerBackendAvailable()) {
    await apiRequest('/api/seed-sample', { method: 'POST' });
    return;
  }
  const acc = await requireStaticAccount();
  const month = getCurrentMonthISO();
  const range = getMonthDateRange(month);
  const makeDate = (day: number) => `${month}-${String(Math.min(day, 28)).padStart(2, '0')}`;

  let activePeriod = (acc.periods || []).find((p) => p.isActive) || (acc.periods || [])[0];
  if (!activePeriod) {
    activePeriod = {
      id: generateDocId('per'),
      userId: acc.uid,
      name: range.label,
      startDate: range.startDate,
      endDate: range.endDate,
      isActive: true,
      notes: 'Periodo mensual de ejemplo.',
    };
    acc.periods = [activePeriod];
  }
  const periodId = activePeriod.id;

  const bgtViviendaId = generateDocId('bgt');
  const bgtAlimId = generateDocId('bgt');
  const bgtServId = generateDocId('bgt');
  const bgtTransId = generateDocId('bgt');

  const sampleBudgets: Budget[] = [
    {
      id: bgtViviendaId,
      userId: acc.uid,
      periodId,
      categoryId: 'cat_vivienda',
      categoryName: 'Vivienda y Alquiler',
      month,
      limitAmount: 1500,
      alertThreshold: 85,
      color: 'slate',
      notes: 'Alquiler y mantenimiento del departamento.',
    },
    {
      id: bgtAlimId,
      userId: acc.uid,
      periodId,
      categoryId: 'cat_alimentacion',
      categoryName: 'Alimentación',
      month,
      limitAmount: 900,
      alertThreshold: 80,
      color: 'emerald',
      notes: 'Supermercado, mercados y almuerzos.',
    },
    {
      id: bgtServId,
      userId: acc.uid,
      periodId,
      categoryId: 'cat_servicios',
      categoryName: 'Servicios y Hogar',
      month,
      limitAmount: 350,
      alertThreshold: 80,
      color: 'sky',
      notes: 'Luz, agua, internet y telefonía.',
    },
    {
      id: bgtTransId,
      userId: acc.uid,
      periodId,
      categoryId: 'cat_transporte',
      categoryName: 'Transporte y Otros',
      month,
      limitAmount: 500,
      alertThreshold: 75,
      color: 'indigo',
      notes: 'Movilidad, combustible y gastos variables.',
    },
  ];

  const sampleTxs: Transaction[] = [
    {
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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
      id: generateDocId('tx'),
      userId: acc.uid,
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

  const sampleTags: TagItem[] = [
    {
      id: generateDocId('tag'),
      userId: acc.uid,
      name: 'Fijo',
      color: 'slate',
      description: 'Compromisos mensuales inevitables.',
    },
    {
      id: generateDocId('tag'),
      userId: acc.uid,
      name: 'Variable',
      color: 'amber',
      description: 'Gastos flexibles del día a día.',
    },
    {
      id: generateDocId('tag'),
      userId: acc.uid,
      name: 'Trabajo',
      color: 'indigo',
      description: 'Movimientos vinculados a actividad laboral.',
    },
    {
      id: generateDocId('tag'),
      userId: acc.uid,
      name: 'Compartido',
      color: 'teal',
      description: 'Gastos divididos con familia o amigos.',
    },
  ];

  acc.transactions = [...sampleTxs, ...acc.transactions];
  acc.budgets = [...sampleBudgets, ...acc.budgets];
  acc.tags = [...sampleTags, ...acc.tags];
  await idbPutAccount(acc);
}
