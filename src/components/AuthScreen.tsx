import React, { useEffect, useState } from 'react';
import {
  sendEmailVerification,
  signOut,
  User,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  claimAdminAccount,
  fetchAuthStatus,
  LocalAuthStatus,
  LocalUser,
  LocalWorkspaceData,
  loginLocalAccount,
} from '../lib/localApi';

import authEditorialImg from '../assets/images/auth_finance_editorial_1795884677150.jpg';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  unverifiedUser?: User | null;
  onVerifiedRefresh?: () => Promise<void>;
  onLocalAuthSuccess: (user: LocalUser, initialWorkspace?: LocalWorkspaceData) => void;
}

const AUTH_IMAGE_PATH = authEditorialImg;

export function AuthScreen({
  unverifiedUser,
  onVerifiedRefresh,
  onLocalAuthSuccess,
}: AuthScreenProps) {
  const [authStatus, setAuthStatus] = useState<LocalAuthStatus | null>(null);
  const [mode, setMode] = useState<'claim_admin' | 'login'>('login');

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        if (!status.adminClaimed && !status.envConfigured) {
          setMode('claim_admin');
          setUsername(status.adminUsername);
        } else {
          setMode('login');
        }
      })
      .catch(() => {
        if (active) setMode('login');
      });
    return () => {
      active = false;
    };
  }, []);

  const showClaimTab = Boolean(authStatus && !authStatus.adminClaimed && !authStatus.envConfigured);
  const adminName = authStatus?.adminUsername || 'admin';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'claim_admin') {
      if (password.length < 4) {
        setError('La contraseña debe tener al menos 4 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
      setLoading(true);
      try {
        const res = await claimAdminAccount(password, displayName.trim() || 'Administrador');
        onLocalAuthSuccess(res.user, res.workspace);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo configurar el usuario admin.');
      } finally {
        setLoading(false);
      }
      return;
    }

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Ingresa tu nombre de usuario.');
      return;
    }
    if (password.length < 4) {
      setError('La contraseña debe tener al menos 4 caracteres.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginLocalAccount(cleanUser, password);
      onLocalAuthSuccess(res.user, res.workspace);
    } catch (err: unknown) {
      const apiErr = err as Error & { code?: string };
      if (apiErr.code === 'ADMIN_NOT_CLAIMED') {
        setMode('claim_admin');
        setConfirmPassword('');
      }
      setError(apiErr.message || 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await sendEmailVerification(unverifiedUser);
      setNotice('Reenviamos el correo de verificación. Revisa tu bandeja o correo no deseado.');
    } catch {
      setError('Espera un momento antes de solicitar otro correo de verificación.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerified = async () => {
    if (!onVerifiedRefresh) return;
    setError(null);
    setLoading(true);
    try {
      await onVerifiedRefresh();
      if (!auth.currentUser?.emailVerified) {
        setError('Aún no detectamos la confirmación. Abre el enlace enviado a tu correo.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Editorial Column */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 bg-slate-900 overflow-hidden flex-col justify-between p-12 text-white">
        {!imgError ? (
          <img
            src={AUTH_IMAGE_PATH}
            alt="Espacio de gestión financiera personal"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-75"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/30" />

        <div className="relative z-10">
          <span className="font-display text-2xl font-bold tracking-tight text-white">
            Caudal
          </span>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white text-balance">
            Un reporte financiero privado para cada persona.
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            Controla períodos con fecha de inicio y fin, presupuestos como etiquetas con descuento automático y exportación completa a Excel o PDF con aislamiento total por usuario.
          </p>

          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-6 text-sm">
            <div>
              <p className="font-medium text-white">Aislamiento total</p>
              <p className="text-xs text-slate-300 mt-1">Nadie ve los datos de otra persona</p>
            </div>
            <div>
              <p className="font-medium text-white">Alta administrada</p>
              <p className="text-xs text-slate-300 mt-1">Solo el administrador crea cuentas</p>
            </div>
            <div>
              <p className="font-medium text-white">Reportes reales</p>
              <p className="text-xs text-slate-300 mt-1">Descarga en Excel y PDF</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 xl:px-24 bg-white">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden mb-8 flex items-center justify-between gap-3">
            <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Caudal
            </span>
            <PWAInstallButton compact />
          </div>

          {unverifiedUser ? (
            <div className="space-y-6">
              <div>
                <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
                  Verifica tu correo electrónico
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Enviamos un enlace de confirmación a{' '}
                  <span className="font-medium text-slate-900">{unverifiedUser.email}</span>.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{notice}</span>
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleCheckVerified}
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  Ya verifiqué mi correo, ingresar
                </button>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  Reenviar correo de verificación
                </button>
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                >
                  Usar otra cuenta o cerrar sesión
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
                  {mode === 'claim_admin'
                    ? `Activar administrador «${adminName}»`
                    : 'Inicia sesión en tu reporte'}
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  {mode === 'claim_admin'
                    ? `Primer acceso: define la contraseña del administrador «${adminName}». Luego podrás crear los usuarios para cada persona desde la pestaña Usuarios.`
                    : 'Ingresa el usuario y contraseña asignados para acceder a tu reporte financiero privado.'}
                </p>
              </div>

              {/* Mode Switcher — only shown on first run before admin password is claimed */}
              {showClaimTab && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('claim_admin');
                      setUsername(adminName);
                      setError(null);
                      setNotice(null);
                    }}
                    className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'claim_admin'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Activar {adminName}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setNotice(null);
                    }}
                    className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{notice}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'claim_admin' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Usuario administrador
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={adminName}
                          disabled
                          className="w-full pl-9 pr-3.5 py-2.5 text-sm font-mono-num border border-slate-200 rounded-lg bg-slate-50 text-slate-700"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="claim-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Nombre visible (opcional)
                      </label>
                      <input
                        id="claim-name"
                        type="text"
                        maxLength={80}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Administrador"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                  </>
                )}

                {mode !== 'claim_admin' && (
                  <div>
                    <label htmlFor="auth-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Usuario
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-username"
                        type="text"
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Ej. admin o tu usuario asignado"
                        required
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    {mode === 'claim_admin' ? 'Elige la contraseña del administrador' : 'Contraseña'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 4 caracteres"
                      required
                      className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'claim_admin' && (
                  <div>
                    <label htmlFor="auth-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirmar contraseña
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-confirm"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repite la contraseña"
                        required
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loading
                    ? 'Verificando...'
                    : mode === 'claim_admin'
                    ? `Activar ${adminName} e ingresar`
                    : 'Ingresar a mi reporte'}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    Las cuentas son creadas exclusivamente por el administrador. Cada persona tiene acceso únicamente a su propio reporte financiero privado.
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
