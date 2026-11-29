import type {
  AccentColor,
  Budget,
  CategoryItem,
  CurrencyCode,
  TagItem,
  Transaction,
  TransactionStatus,
  TransactionType,
  UserProfile,
} from '../types/finance';
import type { BudgetInput, TransactionInput } from './financeService';

// Token held strictly in JS memory (never stored in localStorage/sessionStorage)
let inMemoryToken: string | null = null;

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
}

export interface LocalUser extends UserProfile {
  username: string;
  isAdmin: boolean;
}

export interface LocalWorkspaceData {
  profile: LocalUser;
  transactions: Transaction[];
  budgets: Budget[];
  tags: TagItem[];
  categories: CategoryItem[];
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (inMemoryToken) {
    headers['X-Session-Token'] = inMemoryToken;
  }

  const res = await fetch(url, { ...options, headers });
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

export async function fetchAuthStatus(): Promise<LocalAuthStatus> {
  return apiRequest<LocalAuthStatus>('/api/auth/status');
}

export async function claimAdminAccount(
  password: string,
  displayName?: string
): Promise<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }> {
  const res = await apiRequest<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }>(
    '/api/auth/claim-admin',
    {
      method: 'POST',
      body: JSON.stringify({ password, displayName }),
    }
  );
  setLocalAuthToken(res.token);
  return res;
}

export async function registerLocalAccount(input: {
  username: string;
  password: string;
  displayName: string;
}): Promise<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }> {
  const res = await apiRequest<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  setLocalAuthToken(res.token);
  return res;
}

export async function loginLocalAccount(
  username: string,
  password: string
): Promise<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }> {
  const res = await apiRequest<{ token: string; user: LocalUser; workspace?: LocalWorkspaceData }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }
  );
  setLocalAuthToken(res.token);
  return res;
}

export async function logoutLocalAccount(): Promise<void> {
  try {
    if (inMemoryToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setLocalAuthToken(null);
  }
}

export async function changeLocalPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchLocalWorkspaceData(): Promise<LocalWorkspaceData> {
  return apiRequest<LocalWorkspaceData>('/api/data');
}

export async function updateLocalProfile(updates: {
  displayName: string;
  currency: CurrencyCode;
  monthlyIncomeGoal: number;
}): Promise<LocalUser> {
  const res = await apiRequest<{ profile: LocalUser }>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return res.profile;
}

export async function createLocalTransaction(input: TransactionInput): Promise<Transaction> {
  const res = await apiRequest<{ transaction: Transaction }>('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.transaction;
}

export async function updateLocalTransaction(
  id: string,
  input: TransactionInput
): Promise<Transaction> {
  const res = await apiRequest<{ transaction: Transaction }>(`/api/transactions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return res.transaction;
}

export async function toggleLocalTransactionStatus(
  id: string,
  status: TransactionStatus
): Promise<void> {
  await apiRequest(`/api/transactions/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function deleteLocalTransaction(id: string): Promise<void> {
  await apiRequest(`/api/transactions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createLocalBudget(input: BudgetInput): Promise<Budget> {
  const res = await apiRequest<{ budget: Budget }>('/api/budgets', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.budget;
}

export async function updateLocalBudget(id: string, input: BudgetInput): Promise<Budget> {
  const res = await apiRequest<{ budget: Budget }>(`/api/budgets/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return res.budget;
}

export async function deleteLocalBudget(id: string): Promise<void> {
  await apiRequest(`/api/budgets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createLocalTag(input: {
  name: string;
  color: AccentColor;
  description: string;
}): Promise<TagItem> {
  const res = await apiRequest<{ tag: TagItem }>('/api/tags', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.tag;
}

export async function updateLocalTag(
  id: string,
  input: { name: string; color: AccentColor; description: string }
): Promise<TagItem> {
  const res = await apiRequest<{ tag: TagItem }>(`/api/tags/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return res.tag;
}

export async function deleteLocalTag(id: string): Promise<void> {
  await apiRequest(`/api/tags/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createLocalCategory(input: {
  name: string;
  type: TransactionType;
  color: AccentColor;
}): Promise<CategoryItem> {
  const res = await apiRequest<{ category: CategoryItem }>('/api/categories', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.category;
}

export async function deleteLocalCategory(id: string): Promise<void> {
  await apiRequest(`/api/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function seedLocalSampleData(): Promise<void> {
  await apiRequest('/api/seed-sample', { method: 'POST' });
}
