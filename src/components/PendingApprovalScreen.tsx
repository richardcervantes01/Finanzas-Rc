import React from 'react';
import { Clock, LogOut, ShieldAlert, ShieldBan } from 'lucide-react';
import { formatAccountIdentifier, isInternalUsernameEmail } from '../lib/authIdentifier';
import { ApprovalStatus, UserProfile } from '../types/finance';

interface PendingApprovalScreenProps {
  profile: UserProfile;
  onSignOut: () => Promise<void>;
}

export function PendingApprovalScreen({ profile, onSignOut }: PendingApprovalScreenProps) {
  const status: ApprovalStatus = profile.approvalStatus || 'pending';
  const isRejected = status === 'rejected';

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900">
            Caudal
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
              isRejected
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {isRejected ? (
              <>
                <ShieldBan className="w-3.5 h-3.5" />
                <span>Acceso bloqueado</span>
              </>
            ) : (
              <>
                <Clock className="w-3.5 h-3.5" />
                <span>Pendiente</span>
              </>
            )}
          </span>
        </div>

        <div className="space-y-3">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center ${
              isRejected ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {isRejected ? <ShieldBan className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
          </div>

          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            {isRejected ? 'Acceso no autorizado' : 'Cuenta pendiente de autorización'}
          </h1>

          <p className="text-sm text-slate-600 leading-relaxed">
            {isRejected
              ? 'El administrador ha rechazado o revocado el acceso para esta cuenta. Si necesitas volver a ingresar, comunícate con el administrador.'
              : 'Tu cuenta fue creada correctamente, pero requiere la autorización del administrador antes de poder usar tu reporte financiero.'}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Nombre</span>
            <span className="font-semibold text-slate-900 truncate">{profile.displayName}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">
              {isInternalUsernameEmail(profile.email) ? 'Usuario' : 'Correo'}
            </span>
            <span className="font-medium text-slate-700 truncate">
              {formatAccountIdentifier(profile.email)}
            </span>
          </div>
        </div>

        {!isRejected && (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3 leading-relaxed">
            No necesitas recargar esta página: apenas el administrador apruebe tu acceso, tu cuenta se habilitará automáticamente en tiempo real.
          </p>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
