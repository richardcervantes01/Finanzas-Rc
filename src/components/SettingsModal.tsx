import React, { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
} from 'firebase/auth';
import { CheckCircle2, Cloud, KeyRound, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import { isInternalUsernameEmail } from '../lib/authIdentifier';
import { changeLocalPassword } from '../lib/localApi';
import { CURRENCIES, CurrencyCode, LIMITS, UserProfile } from '../types/finance';
import { TextScaleControl } from './TextScaleControl';
import { ThemePaletteControl } from './ThemePaletteControl';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  sessionMode: 'firebase' | 'local';
  accountLabel: string;
  onSaveProfile: (updates: {
    displayName: string;
    reportName?: string;
    currency: CurrencyCode;
    monthlyIncomeGoal: number;
  }) => Promise<void>;
}

export function SettingsModal({
  open,
  onClose,
  profile,
  sessionMode,
  accountLabel,
  onSaveProfile,
}: SettingsModalProps) {
  const [displayName, setDisplayName] = useState('');
  const [reportName, setReportName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('PEN');
  const [monthlyGoal, setMonthlyGoal] = useState('0');
  const [saving, setSaving] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const [showPwdForm, setShowPwdForm] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdSuccess, setPwdSuccess] = useState(false);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !profile) return;
    setDisplayName(profile.displayName || '');
    setReportName(profile.reportName || `Reporte financiero — ${profile.displayName || 'Usuario'}`);
    setCurrency(profile.currency || 'PEN');
    setMonthlyGoal(String(profile.monthlyIncomeGoal || 0));
    setResetSent(false);
    setShowPwdForm(false);
    setCurrentPwd('');
    setNewPwd('');
    setPwdSuccess(false);
    setError(null);
  }, [open, profile]);

  if (!open || !profile) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const safeName = displayName.trim().slice(0, LIMITS.DISPLAY_NAME_MAX) || profile.displayName;
      await onSaveProfile({
        displayName: safeName,
        reportName: reportName.trim().slice(0, 100) || `Reporte financiero — ${safeName}`,
        currency,
        monthlyIncomeGoal: Math.max(0, parseFloat(monthlyGoal) || 0),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  const handleFirebaseReset = async () => {
    if (!profile.email || isInternalUsernameEmail(profile.email)) return;
    setError(null);
    try {
      await sendPasswordResetEmail(auth, profile.email);
      setResetSent(true);
    } catch {
      setError('No se pudo enviar el correo de cambio de contraseña.');
    }
  };

  const handlePasswordUpdate = async () => {
    setError(null);
    setPwdSuccess(false);
    const minLen = sessionMode === 'firebase' ? 6 : 4;
    if (newPwd.length < minLen) {
      setError(`La nueva contraseña debe tener al menos ${minLen} caracteres.`);
      return;
    }
    if (!currentPwd) {
      setError('Ingresa tu contraseña actual.');
      return;
    }
    setPwdSaving(true);
    try {
      if (sessionMode === 'local') {
        await changeLocalPassword(currentPwd, newPwd);
      } else {
        const user = auth.currentUser;
        if (!user || !user.email) {
          throw new Error('Sesión no disponible. Inicia sesión nuevamente.');
        }
        const credential = EmailAuthProvider.credential(user.email, currentPwd);
        await reauthenticateWithCredential(user, credential);
        await updatePassword(user, newPwd);
      }
      setPwdSuccess(true);
      setCurrentPwd('');
      setNewPwd('');
      setShowPwdForm(false);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('La contraseña actual es incorrecta.');
      } else if (code === 'auth/weak-password') {
        setError('La nueva contraseña es muy débil. Usa al menos 6 caracteres.');
      } else if (code === 'auth/requires-recent-login') {
        setError('Por seguridad, cierra sesión e ingresa nuevamente antes de cambiar tu contraseña.');
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
      }
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Configuración de cuenta
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="set-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nombre de la persona
            </label>
            <input
              id="set-name"
              type="text"
              required
              maxLength={LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          {sessionMode === 'local' && (
            <div>
              <label htmlFor="set-report" className="block text-xs font-medium text-slate-700 mb-1.5">
                Nombre de tu reporte financiero único
              </label>
              <input
                id="set-report"
                type="text"
                maxLength={100}
                value={reportName}
                onChange={(e) => setReportName(e.target.value)}
                placeholder="Ej. Reporte financiero personal"
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {sessionMode === 'local' || isInternalUsernameEmail(profile.email)
                ? 'Usuario de acceso'
                : 'Correo de acceso'}
            </label>
            <input
              type="text"
              disabled
              value={accountLabel}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
            />
          </div>

          <div>
            <label htmlFor="set-currency" className="block text-xs font-medium text-slate-700 mb-1.5">
              Moneda principal
            </label>
            <select
              id="set-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-emerald-600"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-goal" className="block text-xs font-medium text-slate-700 mb-1.5">
              Meta de ingresos mensuales (referencia opcional)
            </label>
            <input
              id="set-goal"
              type="number"
              min="0"
              step="0.01"
              value={monthlyGoal}
              onChange={(e) => setMonthlyGoal(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono-num border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-4">
            <TextScaleControl />
            <ThemePaletteControl />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <p className="text-xs font-medium text-slate-700">Seguridad y contraseña</p>

            {sessionMode === 'firebase' && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
                <Cloud className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  Sincronizado en tiempo real con Firebase Firestore.
                </span>
              </div>
            )}

            {pwdSuccess && (
              <div className="flex items-center gap-2 text-xs text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                <span>Contraseña actualizada correctamente.</span>
              </div>
            )}

            {!showPwdForm ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPwdForm(true)}
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Cambiar contraseña
                </button>

                {sessionMode === 'firebase' && !isInternalUsernameEmail(profile.email) && (
                  resetSent ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Enlace enviado al correo
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFirebaseReset}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Enviar enlace por correo
                    </button>
                  )
                )}
              </div>
            ) : (
              <div className="space-y-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <input
                  type="password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  placeholder="Contraseña actual"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder={
                    sessionMode === 'firebase'
                      ? 'Nueva contraseña (mín. 6 caracteres)'
                      : 'Nueva contraseña (mín. 4 caracteres)'
                  }
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPwdForm(false)}
                    className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={pwdSaving}
                    onClick={handlePasswordUpdate}
                    className="px-3 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {pwdSaving ? 'Actualizando...' : 'Actualizar'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
