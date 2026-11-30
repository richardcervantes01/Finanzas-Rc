import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Session signing key: process.env with secure ephemeral in-memory fallback
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
const ADMIN_UID = 'local_admin';

const VALID_CURRENCIES = new Set(['PEN', 'USD', 'EUR', 'MXN', 'COP', 'CLP']);
const VALID_METHODS = new Set([
  'yape',
  'plin',
  'sip',
  'efectivo',
  'tarjeta_credito',
  'tarjeta_debito',
]);
const VALID_COLORS = new Set([
  'slate',
  'emerald',
  'teal',
  'amber',
  'rose',
  'indigo',
  'sky',
  'violet',
]);

// --- SQLite Database Setup ---
const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
const dbPath = path.join(dataDir, 'caudal.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    report_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT 'PEN',
    monthly_income_goal REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS periods (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    period_id TEXT NOT NULL DEFAULT '',
    budget_id TEXT NOT NULL DEFAULT '',
    budget_name TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL,
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    concept TEXT NOT NULL,
    category_id TEXT NOT NULL,
    category_name TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    tags_json TEXT NOT NULL,
    notes TEXT NOT NULL,
    reference_code TEXT NOT NULL,
    status TEXT NOT NULL,
    is_recurring INTEGER NOT NULL DEFAULT 0,
    receipt_photo TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    period_id TEXT NOT NULL DEFAULT 'all',
    category_id TEXT NOT NULL,
    category_name TEXT NOT NULL,
    month TEXT NOT NULL,
    limit_amount REAL NOT NULL,
    alert_threshold INTEGER NOT NULL DEFAULT 80,
    color TEXT NOT NULL DEFAULT 'emerald',
    notes TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(uid) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_periods_user ON periods(user_id, start_date DESC);
  CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, date DESC);
  CREATE INDEX IF NOT EXISTS idx_budgets_user ON budgets(user_id);
  CREATE INDEX IF NOT EXISTS idx_tags_user ON tags(user_id);
  CREATE INDEX IF NOT EXISTS idx_cats_user ON categories(user_id);
`);

// Safe migrations for existing SQLite databases created before period/budget-tag/admin-user support
const migrationStatements = [
  "ALTER TABLE transactions ADD COLUMN period_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE transactions ADD COLUMN budget_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE transactions ADD COLUMN budget_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE budgets ADD COLUMN period_id TEXT NOT NULL DEFAULT 'all'",
  "ALTER TABLE budgets ADD COLUMN color TEXT NOT NULL DEFAULT 'emerald'",
  "ALTER TABLE users ADD COLUMN report_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE users ADD COLUMN created_by TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE transactions ADD COLUMN receipt_photo TEXT NOT NULL DEFAULT ''",
];
for (const stmt of migrationStatements) {
  try {
    db.exec(stmt);
  } catch {
    // Column already exists
  }
}

// --- Password & Token Security Helpers ---
function hashPassword(password: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPasswordHash(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

interface SessionPayload {
  uid: string;
  username: string;
  isAdmin: boolean;
  jti: string;
  exp: number;
}

const revokedTokens = new Map<string, number>();

function cleanupRevokedTokens() {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) revokedTokens.delete(jti);
  }
}

function signSessionToken(uid: string, username: string, isAdmin: boolean): string {
  const payload: SessionPayload = {
    uid,
    username,
    isAdmin,
    jti: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + 12 * 60 * 60 * 1000, // 12 hours
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp <= Date.now()) return null;
    cleanupRevokedTokens();
    if (revokedTokens.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Simple auth rate limiter (in-memory, 15 failures per 15 min)
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const rec = failedAttempts.get(key);
  if (!rec || rec.resetAt <= now) return true;
  return rec.count < 15;
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const rec = failedAttempts.get(key);
  if (!rec || rec.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    rec.count += 1;
  }
}

function clearFailedAttempts(key: string) {
  failedAttempts.delete(key);
}

// --- Input Sanitizers ---
function clampStr(val: unknown, max: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().replace(/^#+/, '').slice(0, 32);
    if (cleaned.length > 0 && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      out.push(cleaned);
    }
    if (out.length >= 8) break;
  }
  return out;
}

const SAFE_RECEIPT_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizeReceiptPhoto(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 350000) return '';
  return SAFE_RECEIPT_DATA_URL_RE.test(trimmed) ? trimmed : '';
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function ensureAdminProfileRow() {
  const existing = db.prepare('SELECT uid FROM users WHERE uid = ?').get(ADMIN_UID) as
    | { uid: string }
    | undefined;
  if (!existing) {
    const now = new Date().toISOString();
    // Placeholder unmatchable hash when authenticated strictly via env var
    const dummy = hashPassword(crypto.randomBytes(32).toString('hex'));
    db.prepare(
      `INSERT OR IGNORE INTO users
        (uid, username, display_name, report_name, email, password_hash, password_salt, is_admin, is_active, created_by, currency, monthly_income_goal, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 'system', 'PEN', 0, ?, ?)`
    ).run(
      ADMIN_UID,
      ADMIN_USERNAME,
      'Administrador',
      'Reporte financiero — Administrador',
      `${ADMIN_USERNAME}@caudal.local`,
      dummy.hash,
      dummy.salt,
      now,
      now
    );
  }
}

function isAdminClaimedInDb(): boolean {
  const row = db
    .prepare('SELECT uid FROM users WHERE uid = ? AND is_admin = 1')
    .get(ADMIN_UID) as { uid: string } | undefined;
  return Boolean(row);
}

interface AuthedRequest extends Request {
  authUser?: SessionPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const customHeader = req.headers['x-session-token'];
  let token = typeof customHeader === 'string' ? customHeader.trim() : '';
  if (!token) {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
  }
  if (!token) {
    res.status(401).json({ error: 'Sesión no autorizada.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.' });
    return;
  }

  // Verify account still exists, is active, and sync authoritative admin flag from DB
  const userRow = db
    .prepare('SELECT uid, username, is_admin, is_active FROM users WHERE uid = ?')
    .get(payload.uid) as
    | { uid: string; username: string; is_admin: number; is_active: number }
    | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Esta cuenta ya no existe. Inicia sesión nuevamente.' });
    return;
  }
  const isAdmin = Number(userRow.is_admin) === 1 || userRow.uid === ADMIN_UID;
  if (!isAdmin && Number(userRow.is_active) !== 1) {
    res.status(403).json({
      error: 'Tu cuenta está desactivada. Comunícate con el administrador.',
    });
    return;
  }

  req.authUser = {
    ...payload,
    username: String(userRow.username),
    isAdmin,
  };
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser?.isAdmin) {
    res.status(403).json({
      error: 'Acceso denegado. Solo el administrador puede gestionar usuarios.',
    });
    return;
  }
  next();
}

function getWorkspaceSnapshot(uid: string) {
  const userRow = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as
    | Record<string, unknown>
    | undefined;
  if (!userRow) return null;
  const periods = db
    .prepare('SELECT * FROM periods WHERE user_id = ? ORDER BY start_date DESC, created_at DESC')
    .all(uid) as Record<string, unknown>[];
  const txs = db
    .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(uid) as Record<string, unknown>[];
  const budgets = db
    .prepare('SELECT * FROM budgets WHERE user_id = ? ORDER BY created_at DESC')
    .all(uid) as Record<string, unknown>[];
  const tags = db
    .prepare('SELECT * FROM tags WHERE user_id = ? ORDER BY name ASC')
    .all(uid) as Record<string, unknown>[];
  const categories = db
    .prepare('SELECT * FROM categories WHERE user_id = ? ORDER BY name ASC')
    .all(uid) as Record<string, unknown>[];
  return {
    profile: serializeUserRow(userRow),
    periods: periods.map(serializePeriodRow),
    transactions: txs.map(serializeTxRow),
    budgets: budgets.map(serializeBudgetRow),
    tags: tags.map(serializeTagRow),
    categories: categories.map(serializeCategoryRow),
  };
}

function serializeUserRow(row: Record<string, unknown>) {
  const displayName = String(row.display_name || 'Usuario');
  const rawReportName = String(row.report_name || '').trim();
  return {
    uid: String(row.uid),
    username: String(row.username),
    displayName,
    reportName: rawReportName || `Reporte financiero — ${displayName}`,
    email: String(row.email),
    currency: String(row.currency || 'PEN'),
    monthlyIncomeGoal: Number(row.monthly_income_goal) || 0,
    isAdmin: Number(row.is_admin) === 1 || String(row.uid) === ADMIN_UID,
    isActive: Number(row.is_active ?? 1) === 1,
    createdAt: String(row.created_at || ''),
  };
}

function serializePeriodRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    isActive: Number(row.is_active) === 1,
    notes: String(row.notes || ''),
  };
}

function serializeTxRow(row: Record<string, unknown>) {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json || '[]'));
    if (Array.isArray(parsed)) tags = parsed;
  } catch {
    tags = [];
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    periodId: String(row.period_id || ''),
    budgetId: String(row.budget_id || ''),
    budgetName: String(row.budget_name || ''),
    type: String(row.type),
    date: String(row.date),
    amount: Number(row.amount),
    concept: String(row.concept),
    categoryId: String(row.category_id),
    categoryName: String(row.category_name),
    paymentMethod: String(row.payment_method),
    tags,
    notes: String(row.notes || ''),
    referenceCode: String(row.reference_code || ''),
    status: String(row.status),
    isRecurring: Number(row.is_recurring) === 1,
    receiptPhoto: String(row.receipt_photo || ''),
  };
}

function serializeBudgetRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    periodId: String(row.period_id || 'all'),
    categoryId: String(row.category_id),
    categoryName: String(row.category_name),
    month: String(row.month),
    limitAmount: Number(row.limit_amount),
    alertThreshold: Number(row.alert_threshold),
    color: VALID_COLORS.has(String(row.color)) ? String(row.color) : 'emerald',
    notes: String(row.notes || ''),
  };
}

function serializeTagRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    color: String(row.color),
    description: String(row.description || ''),
  };
}

function serializeCategoryRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    type: String(row.type),
    color: String(row.color),
  };
}

// --- Express App ---
const app = express();
app.use(express.json({ limit: '1mb' }));

// --- Auth Endpoints ---
app.get('/api/auth/status', (_req, res) => {
  const envConfigured = getEnvAdminPassword().length > 0;
  const adminClaimed = envConfigured || isAdminClaimedInDb();
  res.json({
    adminUsername: ADMIN_USERNAME,
    adminClaimed,
    envConfigured,
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const envPass = getEnvAdminPassword();
  if (envPass.length > 0) {
    res.status(403).json({
      error: 'La contraseña de administrador ya está definida en las variables de entorno.',
    });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = clampStr(req.body?.displayName, 80) || 'Administrador';

  if (password.length < 4 || password.length > 128) {
    res.status(400).json({ error: 'La contraseña debe tener entre 4 y 128 caracteres.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();

  // Atomic one-time claim: INSERT OR IGNORE guarantees only the first caller can claim admin
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO users
        (uid, username, display_name, report_name, email, password_hash, password_salt, is_admin, is_active, created_by, currency, monthly_income_goal, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 'self_claim', 'PEN', 0, ?, ?)`
    )
    .run(
      ADMIN_UID,
      ADMIN_USERNAME,
      displayName,
      `Reporte financiero — ${displayName}`,
      `${ADMIN_USERNAME}@caudal.local`,
      hash,
      salt,
      now,
      now
    );

  if (result.changes === 0) {
    res.status(409).json({
      error: 'El usuario administrador ya fue configurado anteriormente. Inicia sesión con tu contraseña.',
    });
    return;
  }

  const token = signSessionToken(ADMIN_UID, ADMIN_USERNAME, true);
  const workspace = getWorkspaceSnapshot(ADMIN_UID);
  res.status(201).json({
    token,
    user: workspace!.profile,
    workspace,
  });
});

// Public self-registration is disabled: only the administrator can create personal users
app.post('/api/auth/register', (_req, res) => {
  res.status(403).json({
    error:
      'El registro público está deshabilitado. Solo el administrador puede crear cuentas de usuario.',
  });
});

app.post('/api/auth/login', (req, res) => {
  const username = clampStr(req.body?.username, 60).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
    return;
  }

  const rateKey = `${req.ip || 'local'}:${username}`;
  if (!checkRateLimit(rateKey)) {
    res.status(429).json({
      error: 'Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentar.',
    });
    return;
  }

  // Admin account path: process.env.ADMIN_PASSWORD always takes precedence
  if (username === ADMIN_USERNAME) {
    const envPass = getEnvAdminPassword();
    if (envPass.length > 0) {
      if (!constantTimeCompareStrings(password, envPass)) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }
      clearFailedAttempts(rateKey);
      ensureAdminProfileRow();
      const token = signSessionToken(ADMIN_UID, ADMIN_USERNAME, true);
      const workspace = getWorkspaceSnapshot(ADMIN_UID);
      res.json({ token, user: workspace!.profile, workspace });
      return;
    }

    const adminRow = db
      .prepare('SELECT * FROM users WHERE uid = ? AND is_admin = 1')
      .get(ADMIN_UID) as Record<string, unknown> | undefined;

    if (!adminRow) {
      res.status(409).json({
        code: 'ADMIN_NOT_CLAIMED',
        error: `El usuario «${ADMIN_USERNAME}» aún no tiene contraseña inicial. Configúrala ahora en el panel de acceso inicial.`,
      });
      return;
    }

    const ok = verifyPasswordHash(
      password,
      String(adminRow.password_hash),
      String(adminRow.password_salt)
    );
    if (!ok) {
      recordFailedAttempt(rateKey);
      res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
      return;
    }

    clearFailedAttempts(rateKey);
    const token = signSessionToken(ADMIN_UID, ADMIN_USERNAME, true);
    const workspace = getWorkspaceSnapshot(ADMIN_UID);
    res.json({ token, user: workspace!.profile, workspace });
    return;
  }

  // Standard registered user path
  const userRow = db
    .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
    .get(username, username) as Record<string, unknown> | undefined;

  if (
    !userRow ||
    !verifyPasswordHash(password, String(userRow.password_hash), String(userRow.password_salt))
  ) {
    recordFailedAttempt(rateKey);
    res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    return;
  }

  if (Number(userRow.is_active ?? 1) !== 1 && Number(userRow.is_admin) !== 1) {
    res.status(403).json({
      error: 'Esta cuenta se encuentra desactivada. Comunícate con el administrador.',
    });
    return;
  }

  clearFailedAttempts(rateKey);
  const uid = String(userRow.uid);
  const token = signSessionToken(uid, String(userRow.username), Number(userRow.is_admin) === 1);
  const workspace = getWorkspaceSnapshot(uid);
  res.json({ token, user: workspace!.profile, workspace });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser) {
    revokedTokens.set(req.authUser.jti, req.authUser.exp);
  }
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  if (uid === ADMIN_UID && getEnvAdminPassword().length > 0) {
    res.status(400).json({
      error:
        'La contraseña de admin está configurada mediante la variable ADMIN_PASSWORD en Settings → Secrets.',
    });
    return;
  }

  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (newPassword.length < 4 || newPassword.length > 128) {
    res.status(400).json({ error: 'La nueva contraseña debe tener entre 4 y 128 caracteres.' });
    return;
  }

  const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as
    | Record<string, unknown>
    | undefined;
  if (
    !row ||
    !verifyPasswordHash(currentPassword, String(row.password_hash), String(row.password_salt))
  ) {
    res.status(401).json({ error: 'La contraseña actual no es correcta.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE uid = ?'
  ).run(hash, salt, now, uid);

  res.json({ ok: true });
});

// --- Admin User Management Endpoints (strictly admin-only; never exposes other users' financial records) ---
app.get('/api/admin/users', requireAuth, requireAdmin, (_req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT uid, username, display_name, report_name, email, currency, monthly_income_goal, is_admin, is_active, created_at
       FROM users
       ORDER BY is_admin DESC, created_at DESC`
    )
    .all() as Record<string, unknown>[];
  res.json({
    users: rows.map(serializeUserRow),
  });
});

app.post('/api/admin/users', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const username = clampStr(req.body?.username, 40).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = clampStr(req.body?.displayName, 80);
  const currency = VALID_CURRENCIES.has(req.body?.currency) ? req.body.currency : 'PEN';
  const rawReportName = clampStr(req.body?.reportName, 100);

  if (!displayName) {
    res.status(400).json({ error: 'Ingresa el nombre de la persona.' });
    return;
  }
  if (!/^[a-z0-9._@-]{3,40}$/.test(username)) {
    res.status(400).json({
      error: 'El usuario debe tener entre 3 y 40 caracteres (letras, números, punto, guion o @).',
    });
    return;
  }
  if (username === ADMIN_USERNAME) {
    res.status(409).json({
      error: `El usuario «${ADMIN_USERNAME}» está reservado para el administrador.`,
    });
    return;
  }
  if (password.length < 4 || password.length > 128) {
    res.status(400).json({ error: 'La contraseña debe tener entre 4 y 128 caracteres.' });
    return;
  }

  const existing = db.prepare('SELECT uid FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({ error: 'Ese nombre de usuario ya existe. Elige otro.' });
    return;
  }

  const uid = makeId('usr');
  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const email = username.includes('@') ? username : `${username}@caudal.local`;
  const reportName = rawReportName || `Reporte financiero — ${displayName}`;

  db.prepare(
    `INSERT INTO users
      (uid, username, display_name, report_name, email, password_hash, password_salt, is_admin, is_active, created_by, currency, monthly_income_goal, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, 0, ?, ?)`
  ).run(
    uid,
    username,
    displayName,
    reportName,
    email,
    hash,
    salt,
    req.authUser!.uid,
    currency,
    now,
    now
  );

  const created = db
    .prepare(
      `SELECT uid, username, display_name, report_name, email, currency, monthly_income_goal, is_admin, is_active, created_at
       FROM users WHERE uid = ?`
    )
    .get(uid) as Record<string, unknown>;
  res.status(201).json({ user: serializeUserRow(created) });
});

app.put('/api/admin/users/:uid', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const targetUid = clampStr(req.params.uid, 128);
  const existing = db.prepare('SELECT * FROM users WHERE uid = ?').get(targetUid) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  const targetIsAdmin = Number(existing.is_admin) === 1 || targetUid === ADMIN_UID;
  const displayName = clampStr(req.body?.displayName, 80) || String(existing.display_name);
  const rawReportName = clampStr(req.body?.reportName, 100);
  const reportName = rawReportName || `Reporte financiero — ${displayName}`;
  const currency = VALID_CURRENCIES.has(req.body?.currency)
    ? req.body.currency
    : String(existing.currency || 'PEN');
  const nextActive = targetIsAdmin ? 1 : req.body?.isActive === false ? 0 : 1;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE users
     SET display_name = ?, report_name = ?, currency = ?, is_active = ?, updated_at = ?
     WHERE uid = ?`
  ).run(displayName, reportName, currency, nextActive, now, targetUid);

  const updated = db
    .prepare(
      `SELECT uid, username, display_name, report_name, email, currency, monthly_income_goal, is_admin, is_active, created_at
       FROM users WHERE uid = ?`
    )
    .get(targetUid) as Record<string, unknown>;
  res.json({ user: serializeUserRow(updated) });
});

app.post('/api/admin/users/:uid/reset-password', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const targetUid = clampStr(req.params.uid, 128);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 4 || newPassword.length > 128) {
    res.status(400).json({ error: 'La contraseña debe tener entre 4 y 128 caracteres.' });
    return;
  }
  if (targetUid === ADMIN_UID && getEnvAdminPassword().length > 0) {
    res.status(400).json({
      error: 'La contraseña del administrador está definida en las variables de entorno.',
    });
    return;
  }
  const existing = db.prepare('SELECT uid FROM users WHERE uid = ?').get(targetUid);
  if (!existing) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  const { hash, salt } = hashPassword(newPassword);
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE uid = ?'
  ).run(hash, salt, now, targetUid);

  res.json({ ok: true });
});

app.delete('/api/admin/users/:uid', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const targetUid = clampStr(req.params.uid, 128);
  if (targetUid === ADMIN_UID || targetUid === req.authUser!.uid) {
    res.status(400).json({ error: 'No se puede eliminar la cuenta del administrador.' });
    return;
  }
  const existing = db.prepare('SELECT uid, is_admin FROM users WHERE uid = ?').get(targetUid) as
    | { uid: string; is_admin: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  if (Number(existing.is_admin) === 1) {
    res.status(400).json({ error: 'No se puede eliminar una cuenta de administrador.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE uid = ?').run(targetUid);
  res.json({ ok: true });
});

// --- Protected Finance Data Endpoints ---
app.get('/api/data', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const snapshot = getWorkspaceSnapshot(uid);
  if (!snapshot) {
    res.status(404).json({ error: 'Cuenta no encontrada.' });
    return;
  }
  res.json(snapshot);
});

// Periods CRUD
app.post('/api/periods', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const body = req.body || {};
  const name = clampStr(body.name, 80);
  const startDate =
    typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
      ? body.startDate
      : '';
  const endDate =
    typeof body.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate)
      ? body.endDate
      : '';
  if (!name || !startDate || !endDate || endDate < startDate) {
    res.status(400).json({ error: 'Indica nombre, fecha de inicio y fecha fin válidas.' });
    return;
  }
  const isActive = body.isActive === false ? 0 : 1;
  const notes = clampStr(body.notes, 300);
  const id = makeId('per');
  const now = new Date().toISOString();

  if (isActive === 1) {
    db.prepare('UPDATE periods SET is_active = 0, updated_at = ? WHERE user_id = ?').run(now, uid);
  }

  db.prepare(
    `INSERT INTO periods (id, user_id, name, start_date, end_date, is_active, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, uid, name, startDate, endDate, isActive, notes, now, now);

  const row = db
    .prepare('SELECT * FROM periods WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.status(201).json({ period: serializePeriodRow(row) });
});

app.put('/api/periods/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  const body = req.body || {};
  const name = clampStr(body.name, 80);
  const startDate =
    typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
      ? body.startDate
      : '';
  const endDate =
    typeof body.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate)
      ? body.endDate
      : '';
  if (!name || !startDate || !endDate || endDate < startDate) {
    res.status(400).json({ error: 'Indica nombre, fecha de inicio y fecha fin válidas.' });
    return;
  }
  const isActive = body.isActive === false ? 0 : 1;
  const notes = clampStr(body.notes, 300);
  const now = new Date().toISOString();

  if (isActive === 1) {
    db.prepare('UPDATE periods SET is_active = 0, updated_at = ? WHERE user_id = ? AND id != ?').run(
      now,
      uid,
      id
    );
  }

  const result = db
    .prepare(
      `UPDATE periods
       SET name = ?, start_date = ?, end_date = ?, is_active = ?, notes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(name, startDate, endDate, isActive, notes, now, id, uid);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Periodo no encontrado.' });
    return;
  }
  const row = db
    .prepare('SELECT * FROM periods WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.json({ period: serializePeriodRow(row) });
});

app.patch('/api/periods/:id/activate', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT id FROM periods WHERE id = ? AND user_id = ?')
    .get(id, uid);
  if (!existing) {
    res.status(404).json({ error: 'Periodo no encontrado.' });
    return;
  }
  db.prepare('UPDATE periods SET is_active = 0, updated_at = ? WHERE user_id = ?').run(now, uid);
  db.prepare('UPDATE periods SET is_active = 1, updated_at = ? WHERE id = ? AND user_id = ?').run(
    now,
    id,
    uid
  );
  res.json({ ok: true });
});

app.delete('/api/periods/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  db.prepare('DELETE FROM periods WHERE id = ? AND user_id = ?').run(id, uid);
  res.json({ ok: true });
});

app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const displayName = clampStr(req.body?.displayName, 80) || 'Usuario';
  const rawReportName = clampStr(req.body?.reportName, 100);
  const reportName = rawReportName || `Reporte financiero — ${displayName}`;
  const currency = VALID_CURRENCIES.has(req.body?.currency) ? req.body.currency : 'PEN';
  const goal = Math.max(0, Math.min(999999999, Number(req.body?.monthlyIncomeGoal) || 0));
  const now = new Date().toISOString();

  db.prepare(
    'UPDATE users SET display_name = ?, report_name = ?, currency = ?, monthly_income_goal = ?, updated_at = ? WHERE uid = ?'
  ).run(displayName, reportName, currency, goal, now, uid);

  const row = db.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as Record<string, unknown>;
  res.json({ profile: serializeUserRow(row) });
});

app.post('/api/transactions', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const body = req.body || {};

  const type = body.type === 'income' ? 'income' : 'expense';
  const date =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10);
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999) {
    res.status(400).json({ error: 'Monto inválido.' });
    return;
  }

  let periodId = clampStr(body.periodId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  let budgetId = clampStr(body.budgetId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  let budgetName = clampStr(body.budgetName, 64);

  // Enforce strict ownership on referenced periodId and budgetId
  if (periodId) {
    const ownedPeriod = db
      .prepare('SELECT id FROM periods WHERE id = ? AND user_id = ?')
      .get(periodId, uid);
    if (!ownedPeriod) periodId = '';
  }
  if (budgetId) {
    const ownedBudget = db
      .prepare('SELECT id, category_name FROM budgets WHERE id = ? AND user_id = ?')
      .get(budgetId, uid) as { id: string; category_name: string } | undefined;
    if (!ownedBudget) {
      budgetId = '';
      budgetName = '';
    } else if (!budgetName) {
      budgetName = String(ownedBudget.category_name);
    }
  }

  const concept = clampStr(body.concept, 140) || 'Movimiento';
  const categoryId = clampStr(body.categoryId, 64).replace(/[^a-zA-Z0-9_-]/g, '_') || 'cat_otros_gastos';
  const categoryName = clampStr(body.categoryName, 64) || 'Otros';
  const paymentMethod = VALID_METHODS.has(body.paymentMethod) ? body.paymentMethod : 'yape';
  const tags = sanitizeTags(body.tags);
  const notes = clampStr(body.notes, 1000);
  const referenceCode = clampStr(body.referenceCode, 64);
  const status = body.status === 'pending' ? 'pending' : 'confirmed';
  const isRecurring = body.isRecurring ? 1 : 0;
  const receiptPhoto = sanitizeReceiptPhoto(body.receiptPhoto);

  const id = makeId('tx');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO transactions
      (id, user_id, period_id, budget_id, budget_name, type, date, amount, concept, category_id, category_name, payment_method, tags_json, notes, reference_code, status, is_recurring, receipt_photo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    uid,
    periodId,
    budgetId,
    budgetName,
    type,
    date,
    Number(amount.toFixed(2)),
    concept,
    categoryId,
    categoryName,
    paymentMethod,
    JSON.stringify(tags),
    notes,
    referenceCode,
    status,
    isRecurring,
    receiptPhoto,
    now,
    now
  );

  const row = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.status(201).json({ transaction: serializeTxRow(row) });
});

app.put('/api/transactions/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  const existing = db
    .prepare('SELECT id FROM transactions WHERE id = ? AND user_id = ?')
    .get(id, uid);
  if (!existing) {
    res.status(404).json({ error: 'Movimiento no encontrado.' });
    return;
  }

  const body = req.body || {};
  const type = body.type === 'income' ? 'income' : 'expense';
  const date =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10);
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999) {
    res.status(400).json({ error: 'Monto inválido.' });
    return;
  }

  let periodId = clampStr(body.periodId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  let budgetId = clampStr(body.budgetId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  let budgetName = clampStr(body.budgetName, 64);

  if (periodId) {
    const ownedPeriod = db
      .prepare('SELECT id FROM periods WHERE id = ? AND user_id = ?')
      .get(periodId, uid);
    if (!ownedPeriod) periodId = '';
  }
  if (budgetId) {
    const ownedBudget = db
      .prepare('SELECT id, category_name FROM budgets WHERE id = ? AND user_id = ?')
      .get(budgetId, uid) as { id: string; category_name: string } | undefined;
    if (!ownedBudget) {
      budgetId = '';
      budgetName = '';
    } else if (!budgetName) {
      budgetName = String(ownedBudget.category_name);
    }
  }

  const concept = clampStr(body.concept, 140) || 'Movimiento';
  const categoryId = clampStr(body.categoryId, 64).replace(/[^a-zA-Z0-9_-]/g, '_') || 'cat_otros_gastos';
  const categoryName = clampStr(body.categoryName, 64) || 'Otros';
  const paymentMethod = VALID_METHODS.has(body.paymentMethod) ? body.paymentMethod : 'yape';
  const tags = sanitizeTags(body.tags);
  const notes = clampStr(body.notes, 1000);
  const referenceCode = clampStr(body.referenceCode, 64);
  const status = body.status === 'pending' ? 'pending' : 'confirmed';
  const isRecurring = body.isRecurring ? 1 : 0;
  const receiptPhoto = sanitizeReceiptPhoto(body.receiptPhoto);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE transactions
     SET period_id = ?, budget_id = ?, budget_name = ?, type = ?, date = ?, amount = ?, concept = ?, category_id = ?, category_name = ?,
         payment_method = ?, tags_json = ?, notes = ?, reference_code = ?, status = ?,
         is_recurring = ?, receipt_photo = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    periodId,
    budgetId,
    budgetName,
    type,
    date,
    Number(amount.toFixed(2)),
    concept,
    categoryId,
    categoryName,
    paymentMethod,
    JSON.stringify(tags),
    notes,
    referenceCode,
    status,
    isRecurring,
    receiptPhoto,
    now,
    id,
    uid
  );

  const row = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.json({ transaction: serializeTxRow(row) });
});

app.patch('/api/transactions/:id/status', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  const status = req.body?.status === 'pending' ? 'pending' : 'confirmed';
  const now = new Date().toISOString();

  const result = db
    .prepare('UPDATE transactions SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(status, now, id, uid);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Movimiento no encontrado.' });
    return;
  }
  res.json({ ok: true, status });
});

app.delete('/api/transactions/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?').run(id, uid);
  res.json({ ok: true });
});

// Budgets CRUD
app.post('/api/budgets', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const body = req.body || {};
  const limitAmount = Number(body.limitAmount);
  if (!Number.isFinite(limitAmount) || limitAmount <= 0 || limitAmount > 999999999) {
    res.status(400).json({ error: 'Límite de presupuesto inválido.' });
    return;
  }
  const periodId = clampStr(body.periodId, 64).replace(/[^a-zA-Z0-9_-]/g, '_') || 'all';
  const categoryId = clampStr(body.categoryId, 64).replace(/[^a-zA-Z0-9_-]/g, '_') || 'global';
  const categoryName = clampStr(body.categoryName, 64) || 'Presupuesto General';
  const month =
    body.month === 'monthly' || (typeof body.month === 'string' && /^\d{4}-\d{2}$/.test(body.month))
      ? body.month
      : 'monthly';
  const alertThreshold = Math.max(10, Math.min(100, Math.round(Number(body.alertThreshold) || 80)));
  const color = VALID_COLORS.has(body.color) ? body.color : 'emerald';
  const notes = clampStr(body.notes, 300);
  const id = makeId('bgt');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO budgets
      (id, user_id, period_id, category_id, category_name, month, limit_amount, alert_threshold, color, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    uid,
    periodId,
    categoryId,
    categoryName,
    month,
    Number(limitAmount.toFixed(2)),
    alertThreshold,
    color,
    notes,
    now,
    now
  );

  const row = db
    .prepare('SELECT * FROM budgets WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.status(201).json({ budget: serializeBudgetRow(row) });
});

app.put('/api/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  const body = req.body || {};
  const limitAmount = Number(body.limitAmount);
  if (!Number.isFinite(limitAmount) || limitAmount <= 0 || limitAmount > 999999999) {
    res.status(400).json({ error: 'Límite de presupuesto inválido.' });
    return;
  }
  const periodId = clampStr(body.periodId, 64).replace(/[^a-zA-Z0-9_-]/g, '_') || 'all';
  const categoryId = clampStr(body.categoryId, 64).replace(/[^a-zA-Z0-9_-]/g, '_') || 'global';
  const categoryName = clampStr(body.categoryName, 64) || 'Presupuesto General';
  const month =
    body.month === 'monthly' || (typeof body.month === 'string' && /^\d{4}-\d{2}$/.test(body.month))
      ? body.month
      : 'monthly';
  const alertThreshold = Math.max(10, Math.min(100, Math.round(Number(body.alertThreshold) || 80)));
  const color = VALID_COLORS.has(body.color) ? body.color : 'emerald';
  const notes = clampStr(body.notes, 300);
  const now = new Date().toISOString();

  const result = db
    .prepare(
      `UPDATE budgets
       SET period_id = ?, category_id = ?, category_name = ?, month = ?, limit_amount = ?, alert_threshold = ?, color = ?, notes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(
      periodId,
      categoryId,
      categoryName,
      month,
      Number(limitAmount.toFixed(2)),
      alertThreshold,
      color,
      notes,
      now,
      id,
      uid
    );

  if (result.changes === 0) {
    res.status(404).json({ error: 'Presupuesto no encontrado.' });
    return;
  }
  const row = db
    .prepare('SELECT * FROM budgets WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.json({ budget: serializeBudgetRow(row) });
});

app.delete('/api/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  db.prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?').run(id, uid);
  res.json({ ok: true });
});

// Tags CRUD
app.post('/api/tags', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const name = clampStr(req.body?.name, 32).replace(/^#+/, '');
  if (!name) {
    res.status(400).json({ error: 'Nombre de etiqueta requerido.' });
    return;
  }
  const color = VALID_COLORS.has(req.body?.color) ? req.body.color : 'emerald';
  const description = clampStr(req.body?.description, 160);
  const id = makeId('tag');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO tags (id, user_id, name, color, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, uid, name, color, description, now, now);

  const row = db.prepare('SELECT * FROM tags WHERE id = ? AND user_id = ?').get(id, uid) as Record<
    string,
    unknown
  >;
  res.status(201).json({ tag: serializeTagRow(row) });
});

app.put('/api/tags/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  const name = clampStr(req.body?.name, 32).replace(/^#+/, '');
  if (!name) {
    res.status(400).json({ error: 'Nombre de etiqueta requerido.' });
    return;
  }
  const color = VALID_COLORS.has(req.body?.color) ? req.body.color : 'emerald';
  const description = clampStr(req.body?.description, 160);
  const now = new Date().toISOString();

  const result = db
    .prepare(
      'UPDATE tags SET name = ?, color = ?, description = ?, updated_at = ? WHERE id = ? AND user_id = ?'
    )
    .run(name, color, description, now, id, uid);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Etiqueta no encontrada.' });
    return;
  }
  const row = db.prepare('SELECT * FROM tags WHERE id = ? AND user_id = ?').get(id, uid) as Record<
    string,
    unknown
  >;
  res.json({ tag: serializeTagRow(row) });
});

app.delete('/api/tags/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  db.prepare('DELETE FROM tags WHERE id = ? AND user_id = ?').run(id, uid);
  res.json({ ok: true });
});

// Categories CRUD
app.post('/api/categories', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const name = clampStr(req.body?.name, 48);
  if (!name) {
    res.status(400).json({ error: 'Nombre de categoría requerido.' });
    return;
  }
  const type = req.body?.type === 'income' ? 'income' : 'expense';
  const color = VALID_COLORS.has(req.body?.color) ? req.body.color : 'teal';
  const id = makeId('cat');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO categories (id, user_id, name, type, color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, uid, name, type, color, now, now);

  const row = db
    .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
    .get(id, uid) as Record<string, unknown>;
  res.status(201).json({ category: serializeCategoryRow(row) });
});

app.delete('/api/categories/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const id = clampStr(req.params.id, 128);
  db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?').run(id, uid);
  res.json({ ok: true });
});

// Optional user-triggered sample data seeding
app.post('/api/seed-sample', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authUser!.uid;
  const now = new Date();
  const year = now.getFullYear();
  const monthNum = now.getMonth() + 1;
  const month = `${year}-${String(monthNum).padStart(2, '0')}`;
  const lastDay = new Date(year, monthNum, 0).getDate();
  const startDate = `${month}-01`;
  const endDate = `${month}-${String(lastDay).padStart(2, '0')}`;
  const makeDate = (day: number) => `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
  const iso = now.toISOString();

  // Reuse active period if one exists, otherwise create current month period
  let activePeriod = db
    .prepare('SELECT * FROM periods WHERE user_id = ? AND is_active = 1 LIMIT 1')
    .get(uid) as Record<string, unknown> | undefined;
  let periodId = activePeriod ? String(activePeriod.id) : '';
  if (!periodId) {
    periodId = makeId('per');
    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];
    const periodName = `${monthNames[monthNum - 1]} ${year}`;
    db.prepare(
      `INSERT INTO periods (id, user_id, name, start_date, end_date, is_active, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(periodId, uid, periodName, startDate, endDate, 'Periodo mensual de ejemplo.', iso, iso);
  }

  const bgtViviendaId = makeId('bgt');
  const bgtAlimId = makeId('bgt');
  const bgtServId = makeId('bgt');
  const bgtTransId = makeId('bgt');

  const insertBudget = db.prepare(
    `INSERT INTO budgets
      (id, user_id, period_id, category_id, category_name, month, limit_amount, alert_threshold, color, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertBudget.run(
    bgtViviendaId,
    uid,
    periodId,
    'cat_vivienda',
    'Vivienda y Alquiler',
    month,
    1500,
    85,
    'slate',
    'Alquiler y mantenimiento del departamento.',
    iso,
    iso
  );
  insertBudget.run(
    bgtAlimId,
    uid,
    periodId,
    'cat_alimentacion',
    'Alimentación',
    month,
    900,
    80,
    'emerald',
    'Supermercado, mercados y almuerzos.',
    iso,
    iso
  );
  insertBudget.run(
    bgtServId,
    uid,
    periodId,
    'cat_servicios',
    'Servicios y Hogar',
    month,
    350,
    80,
    'sky',
    'Luz, agua, internet y telefonía.',
    iso,
    iso
  );
  insertBudget.run(
    bgtTransId,
    uid,
    periodId,
    'cat_transporte',
    'Transporte y Otros',
    month,
    500,
    75,
    'indigo',
    'Movilidad, combustible y gastos variables.',
    iso,
    iso
  );

  const sampleTxs = [
    {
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
      isRecurring: 1,
    },
    {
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
      isRecurring: 1,
    },
    {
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
      isRecurring: 0,
    },
    {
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
      isRecurring: 1,
    },
    {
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
      isRecurring: 0,
    },
    {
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
      isRecurring: 0,
    },
    {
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
      isRecurring: 0,
    },
    {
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
      isRecurring: 0,
    },
  ];

  const insertTx = db.prepare(
    `INSERT INTO transactions
      (id, user_id, period_id, budget_id, budget_name, type, date, amount, concept, category_id, category_name, payment_method, tags_json, notes, reference_code, status, is_recurring, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const tx of sampleTxs) {
    insertTx.run(
      makeId('tx'),
      uid,
      periodId,
      tx.budgetId,
      tx.budgetName,
      tx.type,
      tx.date,
      tx.amount,
      tx.concept,
      tx.categoryId,
      tx.categoryName,
      tx.paymentMethod,
      JSON.stringify(tx.tags),
      tx.notes,
      tx.referenceCode,
      tx.status,
      tx.isRecurring,
      iso,
      iso
    );
  }

  const insertTag = db.prepare(
    `INSERT INTO tags (id, user_id, name, color, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertTag.run(makeId('tag'), uid, 'Fijo', 'slate', 'Compromisos mensuales inevitables.', iso, iso);
  insertTag.run(makeId('tag'), uid, 'Variable', 'amber', 'Gastos flexibles del día a día.', iso, iso);
  insertTag.run(makeId('tag'), uid, 'Trabajo', 'indigo', 'Movimientos vinculados a actividad laboral.', iso, iso);
  insertTag.run(makeId('tag'), uid, 'Compartido', 'teal', 'Gastos divididos con familia o amigos.', iso, iso);

  res.status(201).json({ ok: true });
});

// --- Frontend Serving (Vite dev middleware or production dist) ---
async function startServer() {
  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: !disableHmr,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Caudal server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
