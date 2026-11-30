import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Lock,
  Search,
  Shield,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { deleteUserProfileDoc, setUserApprovalStatus } from '../lib/financeService';
import { ApprovalStatus, UserProfile, UserRole } from '../types/finance';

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

export function FirebaseAdminUsersView({
  currentAdminUid,
  users,
  onNotify,
}: FirebaseAdminUsersViewProps) {
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [search, setSearch] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, filter, search]);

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
            Autorización de usuarios
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Las personas pueden crear su cuenta con correo y contraseña, pero solo podrán usarla cuando tú la autorices aquí.
          </p>
        </div>
      </div>

      {/* Privacy guarantee banner */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-slate-900 text-slate-100 text-xs leading-relaxed">
        <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>
          <strong className="text-white font-semibold">Privacidad garantizada en Firestore:</strong>{' '}
          Como administrador únicamente autorizas o revocas el ingreso de cuentas. Los movimientos, presupuestos y saldos de cada persona son estrictamente privados y nadie más puede verlos.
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
                    {u.email} · Registrado: {formatTimestamp(u.createdAt)}
                  </p>
                </div>

                {/* Actions */}
                {!isSelf && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
