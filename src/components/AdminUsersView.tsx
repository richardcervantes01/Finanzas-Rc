import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  ManagedUserAccount,
  createManagedUser,
  deleteManagedUser,
  listManagedUsers,
  resetManagedUserPassword,
  updateManagedUser,
} from '../lib/localApi';
import { CURRENCIES, CurrencyCode, LIMITS } from '../types/finance';

interface AdminUsersViewProps {
  currentAdminUid: string;
  onNotify: (msg: string) => void;
}

function formatCreatedDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function AdminUsersView({ currentAdminUid, onNotify }: AdminUsersViewProps) {
  const [users, setUsers] = useState<ManagedUserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Create / Edit User Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUserAccount | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [reportName, setReportName] = useState('');
  const [reportNameTouched, setReportNameTouched] = useState(false);
  const [currency, setCurrency] = useState<CurrencyCode>('PEN');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<ManagedUserAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<ManagedUserAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await listManagedUsers();
      setUsers(list);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la lista de usuarios.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setDisplayName('');
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setReportName('');
    setReportNameTouched(false);
    setCurrency('PEN');
    setIsActive(true);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (u: ManagedUserAccount) => {
    setEditingUser(u);
    setDisplayName(u.displayName);
    setUsername(u.username);
    setPassword('');
    setReportName(u.reportName);
    setReportNameTouched(true);
    setCurrency(u.currency);
    setIsActive(u.isActive);
    setFormError(null);
    setFormOpen(true);
  };

  const handleDisplayNameChange = (val: string) => {
    setDisplayName(val);
    if (!reportNameTouched) {
      const clean = val.trim();
      setReportName(clean ? `Reporte financiero — ${clean}` : '');
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = displayName.trim();
    if (!cleanName) {
      setFormError('Ingresa el nombre de la persona.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        await updateManagedUser(editingUser.uid, {
          displayName: cleanName,
          reportName: reportName.trim() || `Reporte financiero — ${cleanName}`,
          currency,
          isActive: editingUser.isAdmin ? true : isActive,
        });
        onNotify(`Cuenta de «${cleanName}» actualizada.`);
      } else {
        const cleanUsername = username.trim().toLowerCase();
        if (!/^[a-z0-9._@-]{3,40}$/.test(cleanUsername)) {
          setFormError(
            'El usuario debe tener entre 3 y 40 caracteres (letras, números, punto, guion o @).'
          );
          setSaving(false);
          return;
        }
        if (password.length < 4) {
          setFormError('La contraseña inicial debe tener al menos 4 caracteres.');
          setSaving(false);
          return;
        }
        await createManagedUser({
          displayName: cleanName,
          username: cleanUsername,
          password,
          reportName: reportName.trim() || `Reporte financiero — ${cleanName}`,
          currency,
        });
        onNotify(`Usuario «@${cleanUsername}» creado con su reporte financiero privado.`);
      }
      setFormOpen(false);
      await loadUsers();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el usuario.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u: ManagedUserAccount) => {
    if (u.isAdmin) return;
    try {
      await updateManagedUser(u.uid, {
        displayName: u.displayName,
        reportName: u.reportName,
        currency: u.currency,
        isActive: !u.isActive,
      });
      onNotify(
        !u.isActive
          ? `Acceso reactivado para «${u.displayName}».`
          : `Acceso suspendido para «${u.displayName}».`
      );
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (newPassword.length < 4) {
      setResetError('La nueva contraseña debe tener al menos 4 caracteres.');
      return;
    }
    setResetting(true);
    try {
      await resetManagedUserPassword(resetTarget.uid, newPassword);
      onNotify(`Contraseña restablecida para @${resetTarget.username}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setResetting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteManagedUser(deleteTarget.uid);
      onNotify(`Usuario «${deleteTarget.displayName}» y su reporte privado eliminados.`);
      setDeleteTarget(null);
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setDeleting(false);
    }
  };

  const personalUsers = users.filter((u) => !u.isAdmin);
  const activeCount = users.filter((u) => u.isActive).length;
  const suspendedCount = users.filter((u) => !u.isActive).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Usuarios y reportes individuales
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Solo el administrador crea cuentas. Cada usuario corresponde a una persona con un único reporte financiero privado.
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

      {/* Isolation Policy Notice */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
          <Lock className="w-4 h-4" />
        </div>
        <div className="text-xs text-slate-600 leading-relaxed">
          <p className="font-semibold text-slate-900 text-sm">
            Privacidad y aislamiento estricto por persona
          </p>
          <p className="mt-1">
            Cada usuario inicia sesión con su propio usuario y contraseña, define su período de fechas y gestiona únicamente su reporte financiero individual. Ningún usuario creado puede consultar, editar ni exportar los datos financieros de otras personas.
          </p>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Personas registradas</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-slate-900 mt-2">
            {personalUsers.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            + 1 cuenta de administrador ({users.length} en total)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Cuentas activas</span>
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-emerald-700 mt-2">
            {activeCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">Con acceso a su reporte privado</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Cuentas suspendidas</span>
            <UserX className="w-4 h-4 text-amber-600" />
          </div>
          <p className="font-mono-num text-2xl font-semibold text-slate-900 mt-2">
            {suspendedCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">Bloqueadas temporalmente</p>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Directorio de cuentas ({users.length})
          </h3>
          <span className="text-xs text-slate-500">1 usuario = 1 persona = 1 reporte privado</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Cargando usuarios...</div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">No hay usuarios registrados todavía</p>
            <p className="text-xs text-slate-500">
              Crea el primer usuario para asignarle su reporte financiero individual.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Crear usuario
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-5">Persona</th>
                  <th className="py-3 px-4">Usuario de ingreso</th>
                  <th className="py-3 px-4">Reporte financiero único</th>
                  <th className="py-3 px-4">Moneda</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4">Creado</th>
                  <th className="py-3 px-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {users.map((u) => {
                  const isSelf = u.uid === currentAdminUid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 ${
                              u.isAdmin
                                ? 'bg-slate-900 text-white'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {u.isAdmin ? (
                              <Shield className="w-4 h-4" />
                            ) : (
                              u.displayName.slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {u.displayName}
                              {isSelf && (
                                <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                                  (Tú)
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500">
                              {u.isAdmin ? 'Administrador' : 'Usuario personal'}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="font-mono-num text-xs font-medium text-slate-800 bg-slate-100 px-2 py-1 rounded">
                          @{u.username}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 text-xs text-slate-700">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[240px]">{u.reportName}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs font-mono-num text-slate-700">
                        {u.currency}
                      </td>

                      <td className="py-3.5 px-4">
                        {u.isActive ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Activa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                            <UserX className="w-3.5 h-3.5" />
                            Suspendida
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatCreatedDate(u.createdAt)}
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Editar datos de la persona y reporte"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {!u.isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setNewPassword('');
                                  setShowNewPwd(false);
                                  setResetError(null);
                                }}
                                title="Cambiar contraseña"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                <KeyRound className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(u)}
                                title={u.isActive ? 'Suspender acceso' : 'Reactivar acceso'}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                              >
                                {u.isActive ? (
                                  <UserX className="w-4 h-4" />
                                ) : (
                                  <UserCheck className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                title="Eliminar usuario y su reporte"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit User Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => setFormOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {editingUser ? 'Editar cuenta de usuario' : 'Crear nuevo usuario'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingUser
                    ? `Usuario @${editingUser.username}`
                    : 'Se asignará un único reporte financiero privado a esta persona.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="usr-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nombre de la persona *
                </label>
                <input
                  id="usr-name"
                  type="text"
                  required
                  maxLength={LIMITS.DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => handleDisplayNameChange(e.target.value)}
                  placeholder="Ej. María López"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="usr-username"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Usuario para iniciar sesión *
                </label>
                <input
                  id="usr-username"
                  type="text"
                  required
                  disabled={Boolean(editingUser)}
                  maxLength={40}
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                  placeholder="Ej. mlopez"
                  className={`w-full px-3.5 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600 ${
                    editingUser ? 'bg-slate-50 text-slate-500' : 'bg-white text-slate-900'
                  }`}
                />
                {!editingUser && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Sin espacios. Letras minúsculas, números, punto, guion o @.
                  </p>
                )}
              </div>

              {!editingUser && (
                <div>
                  <label
                    htmlFor="usr-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Contraseña inicial *
                  </label>
                  <div className="relative">
                    <input
                      id="usr-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 4 caracteres"
                      className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="usr-report"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nombre de su reporte financiero único
                </label>
                <input
                  id="usr-report"
                  type="text"
                  maxLength={100}
                  value={reportName}
                  onChange={(e) => {
                    setReportNameTouched(true);
                    setReportName(e.target.value);
                  }}
                  placeholder="Ej. Reporte financiero — María López"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="usr-currency"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Moneda
                  </label>
                  <select
                    id="usr-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.symbol} — {c.code}
                      </option>
                    ))}
                  </select>
                </div>

                {editingUser && !editingUser.isAdmin && (
                  <div>
                    <label
                      htmlFor="usr-status"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Estado de acceso
                    </label>
                    <select
                      id="usr-status"
                      value={isActive ? 'active' : 'suspended'}
                      onChange={(e) => setIsActive(e.target.value === 'active')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
                    >
                      <option value="active">Activa</option>
                      <option value="suspended">Suspendida</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'Guardando...'
                    : editingUser
                    ? 'Guardar cambios'
                    : 'Crear usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Cambiar contraseña
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {resetTarget.displayName} (@{resetTarget.username})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              {resetError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {resetError}
                </div>
              )}
              <div>
                <label
                  htmlFor="reset-pwd"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nueva contraseña
                </label>
                <div className="relative">
                  <input
                    id="reset-pwd"
                    type={showNewPwd ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {resetting ? 'Guardando...' : 'Actualizar clave'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Eliminar usuario «{deleteTarget.displayName}»
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Esta acción eliminará la cuenta <span className="font-mono-num font-semibold">@{deleteTarget.username}</span> junto con todo su reporte financiero privado (períodos, presupuestos y movimientos). No se puede deshacer.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Eliminando...' : 'Eliminar definitivamente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
