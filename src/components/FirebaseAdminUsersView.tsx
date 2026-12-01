import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Search,
  Shield,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  adminCreateFirebaseUser,
  adminSendPasswordReset,
  deleteUserProfileDoc,
  setUserApprovalStatus,
} from '../lib/financeService';
import {
  formatAccountIdentifier,
  formatRawLoginValue,
  isInternalUsernameEmail,
} from '../lib/authIdentifier';
import {
  ApprovalStatus,
  CURRENCIES,
  CurrencyCode,
  LIMITS,
  UserProfile,
  UserRole,
} from '../types/finance';

interface FirebaseAdminUsersViewProps {
  currentAdminUid: string;
  users: UserProfile[];
  onNotify: (msg: string) => void;
}

type FilterStatus = 'all' | ApprovalStatus;

function formatTimestamp(ts?: UserProfile['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Recién registrado';
  return ts.toDate().toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function FirebaseAdminUsersView({
  currentAdminUid,
  users,
  onNotify,
}: FirebaseAdminUsersViewProps) {
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [search, setSearch] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create User Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(true);
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('PEN');
  const [newRole, setNewRole] = useState<UserRole>('user');
  const [autoApprove, setAutoApprove] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    displayName: string;
    email: string;
    password: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [sendingReset, setSendingReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const u of users) {
      const st = u.approvalStatus || 'pending';
      if (st === 'pending') pending += 1;
      else if (st === 'approved') approved += 1;
      else rejected += 1;
    }
    return { total: users.length, pending, approved, rejected };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const st = u.approvalStatus || 'pending';
      if (filter !== 'all' && st !== filter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        formatAccountIdentifier(u.email).toLowerCase().includes(q)
      );
    });
  }, [users, filter, search]);

  const openCreateModal = () => {
    setNewName('');
    setNewEmail('');
    setNewPassword(generateTempPassword());
    setShowNewPassword(true);
    setNewCurrency('PEN');
    setNewRole('user');
    setAutoApprove(true);
    setCreateError(null);
    setCreatedCredentials(null);
    setCopiedCreds(false);
    setCreateOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const created = await adminCreateFirebaseUser(currentAdminUid, {
        displayName: newName,
        email: newEmail,
        password: newPassword,
        currency: newCurrency,
        autoApprove,
        role: newRole,
      });
      setCreatedCredentials({
        displayName: created.displayName,
        email: created.email,
        password: newPassword,
      });
      onNotify(`Usuario «${created.displayName}» creado correctamente.`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const loginId = formatRawLoginValue(createdCredentials.email);
    const label = isInternalUsernameEmail(createdCredentials.email) ? 'Usuario' : 'Correo';
    const text = `Acceso a Caudal\nNombre: ${createdCredentials.displayName}\n${label}: ${loginId}\nContraseña: ${createdCredentials.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleConfirmResetPassword = async () => {
    if (!resetTarget) return;
    setResetError(null);
    setSendingReset(true);
    try {
      await adminSendPasswordReset(resetTarget.email);
      onNotify(`Enlace de restablecimiento enviado a ${resetTarget.email}.`);
      setResetTarget(null);
    } catch (err) {
      setResetError(
        err instanceof Error ? err.message : 'No se pudo enviar el enlace de restablecimiento.'
      );
    } finally {
      setSendingReset(false);
    }
  };

  const handleUpdateAccess = async (
    target: UserProfile,
    nextStatus: ApprovalStatus,
    nextRole: UserRole = target.role || 'user'
  ) => {
    setError(null);
    setBusyUid(target.uid);
    try {
      await setUserApprovalStatus(currentAdminUid, target.uid, nextStatus, nextRole);
      if (nextStatus === 'approved') {
        onNotify(`Cuenta de «${target.displayName}» autorizada.`);
      } else if (nextStatus === 'rejected') {
        onNotify(`Acceso bloqueado para «${target.displayName}».`);
      } else {
        onNotify(`Cuenta de «${target.displayName}» marcada como pendiente.`);
      }
    } catch {
      setError('No se pudo actualizar el estado de esta cuenta. Intenta nuevamente.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdmin = async (target: UserProfile) => {
    const nextRole: UserRole = target.role === 'admin' ? 'user' : 'admin';
    await handleUpdateAccess(target, 'approved', nextRole);
  };

  const handleRemoveProfile = async (target: UserProfile) => {
    setError(null);
    setBusyUid(target.uid);
    try {
      await deleteUserProfileDoc(target.uid);
      onNotify(`Registro de «${target.displayName}» eliminado de la lista.`);
    } catch {
      setError('No se pudo eliminar el registro de perfil.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 tracking-tight">
            Gestión y autorización de usuarios
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Crea cuentas nuevas, autoriza o revoca accesos y envía enlaces para restablecer contraseñas.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Crear usuario
        </button>
      </div>

      {/* Privacy guarantee banner */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-slate-900 text-slate-100 text-xs leading-relaxed">
        <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>
          <strong className="text-white font-semibold">Privacidad garantizada en Firestore:</strong>{' '}
          Como administrador únicamente gestionas el acceso de las cuentas. Los movimientos, presupuestos y saldos de cada persona son estrictamente privados y nadie más puede verlos.
        </span>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pendientes</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-amber-700 mt-2">
            {counts.pending}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Autorizados</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-emerald-700 mt-2">
            {counts.approved}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Bloqueados</span>
            <ShieldBan className="w-4 h-4 text-rose-600" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-rose-700 mt-2">
            {counts.rejected}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total cuentas</span>
            <Users className="w-4 h-4 text-slate-500" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-slate-900 mt-2">
            {counts.total}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todos (${counts.total})` },
              { id: 'pending', label: `Pendientes (${counts.pending})` },
              { id: 'approved', label: `Autorizados (${counts.approved})` },
              { id: 'rejected', label: `Bloqueados (${counts.rejected})` },
            ] as { id: FilterStatus; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre o correo..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* User List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
        {filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No hay cuentas en esta vista todavía.
          </div>
        ) : (
          filteredUsers.map((u) => {
            const st: ApprovalStatus = u.approvalStatus || 'pending';
            const isSelf = u.uid === currentAdminUid;
            const isUserAdmin = u.role === 'admin';
            const isBusy = busyUid === u.uid;

            return (
              <div
                key={u.uid}
                className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">
                      {u.displayName}
                    </span>

                    {isSelf && (
                      <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-600">
                        Tú
                      </span>
                    )}

                    {isUserAdmin && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <Shield className="w-3 h-3" />
                        Administrador
                      </span>
                    )}

                    {st === 'pending' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-amber-50 text-amber-800 border border-amber-200">
                        <Clock className="w-3 h-3" />
                        Pendiente de autorización
                      </span>
                    )}
                    {st === 'approved' && !isUserAdmin && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ShieldCheck className="w-3 h-3" />
                        Autorizado
                      </span>
                    )}
                    {st === 'rejected' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-rose-50 text-rose-700 border border-rose-200">
                        <ShieldBan className="w-3 h-3" />
                        Bloqueado
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 truncate">
                    {formatAccountIdentifier(u.email)} · Registrado: {formatTimestamp(u.createdAt)}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setResetError(null);
                      setResetTarget(u);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Restablecer clave
                  </button>

                  {!isSelf && (
                    <>
                      {st !== 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateAccess(u, 'approved', u.role || 'user')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Autorizar
                        </button>
                      )}

                      {st !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateAccess(u, 'rejected', 'user')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 bg-white hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          {st === 'pending' ? 'Rechazar' : 'Revocar acceso'}
                        </button>
                      )}

                      {st === 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleAdmin(u)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          {isUserAdmin ? 'Quitar admin' : 'Hacer admin'}
                        </button>
                      )}

                      {st === 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRemoveProfile(u)}
                          title="Eliminar de esta lista"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 border border-slate-200 bg-white hover:text-rose-700 hover:border-rose-200 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Quitar
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {createdCredentials ? 'Usuario creado' : 'Crear nuevo usuario'}
              </h3>
              <button
                type="button"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdCredentials ? (
              <div className="p-6 space-y-4 overflow-y-auto">
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    La cuenta fue creada en Firebase. Comparte estos datos con la persona para que pueda ingresar.
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Nombre</span>
                    <span className="font-semibold text-slate-900">{createdCredentials.displayName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">
                      {isInternalUsernameEmail(createdCredentials.email) ? 'Usuario' : 'Correo'}
                    </span>
                    <span className="font-mono-num text-slate-900">
                      {formatRawLoginValue(createdCredentials.email)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Contraseña</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {createdCredentials.password}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedCreds ? 'Copiado' : 'Copiar accesos'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateUser} className="p-6 space-y-4 overflow-y-auto">
                {createError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {createError}
                  </div>
                )}

                <div>
                  <label htmlFor="admin-new-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nombre completo
                  </label>
                  <input
                    id="admin-new-name"
                    type="text"
                    required
                    maxLength={LIMITS.DISPLAY_NAME_MAX}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ej. Richard Cervantes"
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label htmlFor="admin-new-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Usuario o correo electrónico
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-new-email"
                      type="text"
                      autoCapitalize="none"
                      autoCorrect="off"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="Ej. rcervantes o persona@ejemplo.com"
                      className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Puedes usar un usuario corto (ej. <span className="font-mono-num">rcervantes</span>) o un correo real (permite enviar enlace de recuperación).
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="admin-new-pwd" className="block text-xs font-medium text-slate-700">
                      Contraseña inicial
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewPassword(generateTempPassword())}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    >
                      Generar contraseña
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-new-pwd"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full pl-9 pr-10 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="admin-new-currency" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Moneda inicial
                    </label>
                    <select
                      id="admin-new-currency"
                      value={newCurrency}
                      onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.symbol} — {c.code}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="admin-new-role" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Rol
                    </label>
                    <select
                      id="admin-new-role"
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
                    >
                      <option value="user">Usuario estándar</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={autoApprove}
                    onChange={(e) => setAutoApprove(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Autorizar acceso inmediatamente (sin quedar pendiente)</span>
                </label>

                <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                  >
                    {creating ? 'Creando...' : 'Crear usuario'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => !sendingReset && setResetTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Restablecer contraseña
              </h3>
              <button
                type="button"
                disabled={sendingReset}
                onClick={() => setResetTarget(null)}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {resetError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {resetError}
                </div>
              )}

              {isInternalUsernameEmail(resetTarget.email) ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600 leading-relaxed">
                    La cuenta <strong className="text-slate-900">{formatAccountIdentifier(resetTarget.email)}</strong> ({resetTarget.displayName}) usa un usuario corto sin bandeja de correo electrónico, por lo que Firebase no puede enviarle un enlace por email.
                  </p>
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                    El usuario puede cambiar su contraseña en cualquier momento desde <strong>Ajustes → Cambiar contraseña</strong>. Si necesita restablecer contraseñas por correo en el futuro, crea la cuenta con un correo electrónico real.
                  </p>
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setResetTarget(null)}
                      className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                    >
                      Entendido
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Enviaremos un correo oficial de Firebase a{' '}
                    <strong className="text-slate-900">{resetTarget.email}</strong> ({resetTarget.displayName}) con un enlace seguro para que pueda definir una nueva contraseña.
                  </p>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={sendingReset}
                      onClick={() => setResetTarget(null)}
                      className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={sendingReset}
                      onClick={handleConfirmResetPassword}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" />
                      {sendingReset ? 'Enviando...' : 'Enviar enlace'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
