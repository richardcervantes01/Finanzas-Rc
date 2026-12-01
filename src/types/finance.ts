import type { Timestamp } from 'firebase/firestore';

export type TransactionType = 'expense' | 'income';

export type PaymentMethod =
  | 'yape'
  | 'plin'
  | 'sip'
  | 'efectivo'
  | 'tarjeta_credito'
  | 'tarjeta_debito';

export type TransactionStatus = 'confirmed' | 'pending';

export type CurrencyCode = 'PEN' | 'USD' | 'EUR' | 'MXN' | 'COP' | 'CLP';

export type AccentColor =
  | 'slate'
  | 'emerald'
  | 'teal'
  | 'amber'
  | 'rose'
  | 'indigo'
  | 'sky'
  | 'violet';

export type UserRole = 'admin' | 'user';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface UserProfile {
  uid: string;
  displayName: string;
  reportName?: string;
  email: string;
  currency: CurrencyCode;
  monthlyIncomeGoal: number;
  role?: UserRole;
  approvalStatus?: ApprovalStatus;
  approvedBy?: string;
  isAdmin?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Period {
  id: string;
  userId: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  isActive: boolean;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Transaction {
  id: string;
  userId: string;
  periodId: string;
  budgetId: string;
  budgetName: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  amount: number;
  concept: string; // Gasto en / Ingreso en
  categoryId: string;
  categoryName: string;
  paymentMethod: PaymentMethod;
  tags: string[];
  notes: string;
  referenceCode: string;
  status: TransactionStatus;
  isRecurring: boolean;
  receiptPhoto?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Budget {
  id: string;
  userId: string;
  periodId: string; // Specific period ID or 'all'
  categoryId: string; // 'global', category ID, or custom tag ID
  categoryName: string; // Budget tag label (e.g. "Alimentación", "Alquiler", "Viaje")
  month: string; // 'monthly' or YYYY-MM
  limitAmount: number;
  alertThreshold: number; // 10 - 100
  color: AccentColor;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TagItem {
  id: string;
  userId: string;
  name: string;
  color: AccentColor;
  description: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CategoryItem {
  id: string;
  userId?: string;
  name: string;
  type: TransactionType;
  color: AccentColor;
  isDefault?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface BudgetLedgerEntry {
  transaction: Transaction;
  balanceBefore: number;
  deducted: number;
  balanceAfter: number;
}

export interface BudgetBalanceSummary {
  budget: Budget;
  initialAmount: number;
  totalSpent: number;
  remainingAmount: number;
  percentUsed: number;
  status: 'Dentro de límite' | 'Cerca del límite' | 'Excedido';
  entries: BudgetLedgerEntry[];
}

export const PAYMENT_METHODS: {
  id: PaymentMethod;
  label: string;
  shortLabel: string;
  group: string;
}[] = [
  { id: 'yape', label: 'Yape', shortLabel: 'Yape', group: 'Billetera digital' },
  { id: 'plin', label: 'Plin', shortLabel: 'Plin', group: 'Billetera digital' },
  { id: 'sip', label: 'SIP', shortLabel: 'SIP', group: 'Transferencia interbancaria' },
  { id: 'efectivo', label: 'Efectivo', shortLabel: 'Efectivo', group: 'Dinero físico' },
  { id: 'tarjeta_debito', label: 'Tarjeta de débito', shortLabel: 'T. Débito', group: 'Tarjeta bancaria' },
  { id: 'tarjeta_credito', label: 'Tarjeta de crédito', shortLabel: 'T. Crédito', group: 'Tarjeta bancaria' },
];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  yape: 'Yape',
  plin: 'Plin',
  sip: 'SIP',
  efectivo: 'Efectivo',
  tarjeta_debito: 'Tarjeta de débito',
  tarjeta_credito: 'Tarjeta de crédito',
};

export const CURRENCIES: { code: CurrencyCode; symbol: string; name: string; locale: string }[] = [
  { code: 'PEN', symbol: 'S/', name: 'Sol peruano (PEN)', locale: 'es-PE' },
  { code: 'USD', symbol: '$', name: 'Dólar estadounidense (USD)', locale: 'en-US' },
  { code: 'EUR', symbol: '€', name: 'Euro (EUR)', locale: 'es-ES' },
  { code: 'MXN', symbol: 'MX$', name: 'Peso mexicano (MXN)', locale: 'es-MX' },
  { code: 'COP', symbol: 'COP$', name: 'Peso colombiano (COP)', locale: 'es-CO' },
  { code: 'CLP', symbol: 'CLP$', name: 'Peso chileno (CLP)', locale: 'es-CL' },
];

export const ACCENT_COLORS: {
  id: AccentColor;
  label: string;
  hex: string;
  barClass: string;
  textClass: string;
  softBgClass: string;
}[] = [
  { id: 'slate', label: 'Pizarra', hex: '#475569', barClass: 'bg-slate-600', textClass: 'text-slate-700', softBgClass: 'bg-slate-100' },
  { id: 'emerald', label: 'Esmeralda', hex: '#059669', barClass: 'bg-emerald-600', textClass: 'text-emerald-700', softBgClass: 'bg-emerald-50' },
  { id: 'teal', label: 'Turquesa', hex: '#0d9488', barClass: 'bg-teal-600', textClass: 'text-teal-700', softBgClass: 'bg-teal-50' },
  { id: 'sky', label: 'Azul cielo', hex: '#0284c7', barClass: 'bg-sky-600', textClass: 'text-sky-700', softBgClass: 'bg-sky-50' },
  { id: 'indigo', label: 'Índigo', hex: '#4f46e5', barClass: 'bg-indigo-600', textClass: 'text-indigo-700', softBgClass: 'bg-indigo-50' },
  { id: 'amber', label: 'Ámbar', hex: '#d97706', barClass: 'bg-amber-600', textClass: 'text-amber-700', softBgClass: 'bg-amber-50' },
  { id: 'rose', label: 'Carmesí', hex: '#e11d48', barClass: 'bg-rose-600', textClass: 'text-rose-700', softBgClass: 'bg-rose-50' },
  { id: 'violet', label: 'Amatista', hex: '#7c3aed', barClass: 'bg-violet-600', textClass: 'text-violet-700', softBgClass: 'bg-violet-50' },
];

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 'cat_alimentacion', name: 'Alimentación', type: 'expense', color: 'emerald', isDefault: true },
  { id: 'cat_vivienda', name: 'Vivienda y Alquiler', type: 'expense', color: 'slate', isDefault: true },
  { id: 'cat_servicios', name: 'Servicios (Luz, Agua, Internet)', type: 'expense', color: 'sky', isDefault: true },
  { id: 'cat_transporte', name: 'Transporte y Movilidad', type: 'expense', color: 'indigo', isDefault: true },
  { id: 'cat_salud', name: 'Salud y Farmacia', type: 'expense', color: 'rose', isDefault: true },
  { id: 'cat_educacion', name: 'Educación y Cursos', type: 'expense', color: 'teal', isDefault: true },
  { id: 'cat_entretenimiento', name: 'Entretenimiento y Ocio', type: 'expense', color: 'amber', isDefault: true },
  { id: 'cat_compras', name: 'Compras Personales', type: 'expense', color: 'violet', isDefault: true },
  { id: 'cat_deudas', name: 'Cuotas y Tarjetas', type: 'expense', color: 'rose', isDefault: true },
  { id: 'cat_ahorro', name: 'Ahorro', type: 'expense', color: 'emerald', isDefault: true },
  { id: 'cat_otros_gastos', name: 'Otros Gastos', type: 'expense', color: 'slate', isDefault: true },
  { id: 'cat_salario', name: 'Salario / Sueldo', type: 'income', color: 'emerald', isDefault: true },
  { id: 'cat_freelance', name: 'Honorarios / Freelance', type: 'income', color: 'teal', isDefault: true },
  { id: 'cat_negocio', name: 'Ventas y Negocio', type: 'income', color: 'sky', isDefault: true },
  { id: 'cat_inversiones', name: 'Inversiones y Dividendos', type: 'income', color: 'indigo', isDefault: true },
  { id: 'cat_reembolsos', name: 'Reembolsos y Devoluciones', type: 'income', color: 'amber', isDefault: true },
  { id: 'cat_otros_ingresos', name: 'Otros Ingresos', type: 'income', color: 'slate', isDefault: true },
];

export const SUGGESTED_TAGS = [
  'Fijo',
  'Variable',
  'Necesario',
  'Recurrente',
  'Reembolsable',
  'Trabajo',
  'Familia',
  'Compartido',
  'Urgente',
  'Ahorro',
];

export const DYNAMIC_NOTE_SNIPPETS: { label: string; text: string }[] = [
  { label: 'Con boleta/factura', text: 'Comprobante guardado (boleta/factura).' },
  { label: 'Pago compartido', text: 'Gasto compartido entre 2 personas.' },
  { label: 'Cuota mensual', text: 'Pago correspondiente a cuota mensual.' },
  { label: 'Reembolsable', text: 'Pendiente de reembolso.' },
  { label: 'Servicio mensual', text: 'Pago del periodo mensual.' },
  { label: 'Sin recargo', text: 'Transferencia directa sin comisión.' },
];

export const LIMITS = {
  DISPLAY_NAME_MAX: 80,
  PERIOD_NAME_MAX: 80,
  CONCEPT_MAX: 140,
  CATEGORY_NAME_MAX: 64,
  TAG_NAME_MAX: 32,
  TAGS_MAX_COUNT: 8,
  NOTES_MAX: 1000,
  BUDGET_NOTES_MAX: 300,
  TAG_DESC_MAX: 160,
  REFERENCE_MAX: 64,
  AMOUNT_MAX: 999999999,
  RECEIPT_PHOTO_MAX_CHARS: 350000,
};

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeReceiptPhoto(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > LIMITS.RECEIPT_PHOTO_MAX_CHARS) return '';
  return SAFE_IMAGE_DATA_URL_RE.test(trimmed) ? trimmed : '';
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export function getCurrencySymbol(code: CurrencyCode): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? 'S/';
}

export function formatMoney(
  amount: number,
  currency: CurrencyCode = 'PEN',
  hidden = false
): string {
  const symbol = getCurrencySymbol(currency);
  if (hidden) return `${symbol} •••••`;
  const formatted = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
  return `${symbol} ${formatted}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentMonthISO(): string {
  return getTodayISO().slice(0, 7);
}

export function getMonthDateRange(yearMonth?: string): { startDate: string; endDate: string; label: string } {
  const ym = yearMonth || getCurrentMonthISO();
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(lastDay).padStart(2, '0')}`,
    label: formatMonthLabel(ym),
  };
}

export function getDaysInPeriod(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00`);
  const e = new Date(`${endDate}T00:00:00`);
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Number.isFinite(diff) && diff > 0 ? diff : 1;
}

export function getRemainingDaysInPeriod(startDate: string, endDate: string): number {
  const today = getTodayISO();
  if (today > endDate) return 0;
  const from = today < startDate ? startDate : today;
  return getDaysInPeriod(from, endDate);
}

export function isTxInPeriod(tx: Transaction, period: Period | null): boolean {
  if (!period) return true;
  if (tx.periodId && tx.periodId === period.id) return true;
  return tx.date >= period.startDate && tx.date <= period.endDate;
}

export function isBudgetInPeriod(budget: Budget, period: Period | null): boolean {
  if (!period) return true;
  if (!budget.periodId || budget.periodId === 'all') return true;
  return budget.periodId === period.id;
}

export function isSavingsTransaction(tx: Transaction): boolean {
  if (tx.type !== 'expense') return false;
  if (tx.categoryId === 'cat_ahorro') return true;
  if (tx.categoryName.trim().toLowerCase() === 'ahorro') return true;
  return tx.tags.some((t) => t.trim().toLowerCase() === 'ahorro');
}

export function doesExpenseMatchBudget(tx: Transaction, budget: Budget): boolean {
  if (tx.type !== 'expense') return false;
  if (tx.budgetId) {
    return tx.budgetId === budget.id;
  }
  if (budget.categoryId === 'global') return true;
  if (tx.categoryId === budget.categoryId) return true;
  const labelLower = budget.categoryName.toLowerCase();
  return tx.tags.some((t) => t.toLowerCase() === labelLower);
}

export function computeBudgetBalances(
  budgets: Budget[],
  periodTransactions: Transaction[]
): BudgetBalanceSummary[] {
  const expenses = periodTransactions
    .filter((t) => t.type === 'expense')
    .sort((a, b) => a.date.localeCompare(b.date));

  return budgets.map((budget) => {
    const matched = expenses.filter((tx) => doesExpenseMatchBudget(tx, budget));
    let running = budget.limitAmount;
    const entries: BudgetLedgerEntry[] = matched.map((tx) => {
      const before = running;
      const after = Number((running - tx.amount).toFixed(2));
      running = after;
      return {
        transaction: tx,
        balanceBefore: before,
        deducted: tx.amount,
        balanceAfter: after,
      };
    });
    const totalSpent = Number(matched.reduce((s, tx) => s + tx.amount, 0).toFixed(2));
    const remainingAmount = Number((budget.limitAmount - totalSpent).toFixed(2));
    const percentUsed = budget.limitAmount > 0 ? (totalSpent / budget.limitAmount) * 100 : 0;
    const status: BudgetBalanceSummary['status'] =
      percentUsed >= 100
        ? 'Excedido'
        : percentUsed >= budget.alertThreshold
        ? 'Cerca del límite'
        : 'Dentro de límite';

    return {
      budget,
      initialAmount: budget.limitAmount,
      totalSpent,
      remainingAmount,
      percentUsed,
      status,
      entries,
    };
  });
}

export function formatDisplayDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-');
  const months = [
    'ene', 'feb', 'mar', 'abr', 'may', 'jun',
    'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
  ];
  const monthIdx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
  return `${d} ${months[monthIdx]} ${y}`;
}

export function formatPeriodRange(startDate: string, endDate: string): string {
  return `${formatDisplayDate(startDate)} — ${formatDisplayDate(endDate)}`;
}

export function formatMonthLabel(monthStr: string): string {
  if (monthStr === 'monthly') return 'Recurrente';
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-');
  const months = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];
  const idx = Math.max(0, Math.min(11, parseInt(m, 10) - 1));
  return `${months[idx]} ${y}`;
}
