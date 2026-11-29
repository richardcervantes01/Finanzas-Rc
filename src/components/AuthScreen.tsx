import React, { useEffect, useState } from 'react';
import {
  sendEmailVerification,
  signInWithPopup,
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
import { auth, googleProvider } from '../lib/firebase';
import {
  claimAdminAccount,
  fetchAuthStatus,
  LocalAuthStatus,
  LocalUser,
  LocalWorkspaceData,
  loginLocalAccount,
  registerLocalAccount,
} from '../lib/localApi';

import authEditorialImg from '../assets/images/auth_finance_editorial_1795884677150.jpg';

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
  const [mode, setMode] = useState<'claim_admin' | 'login' | 'register'>('login');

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

    if (mode === 'register') {
      if (!displayName.trim()) {
        setError('Ingresa tu nombre visible.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginLocalAccount(cleanUser, password);
        onLocalAuthSuccess(res.user, res.workspace);
      } else {
        const res = await registerLocalAccount({
          username: cleanUser,
          password,
          displayName: displayName.trim(),
        });
        onLocalAuthSuccess(res.user, res.workspace);
      }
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

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Se cerró la ventana de Google antes de completar el acceso.');
      } else {
        setError('No se pudo completar el inicio de sesión con Google.');
      }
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
            Tus finanzas personales, claras y protegidas en un solo lugar.
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            Registra cada gasto e ingreso con Yape, Plin, SIP, efectivo o tarjetas, controla tus presupuestos mensuales y exporta reportes listos en PDF o Excel.
          </p>

          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-6 text-sm">
            <div>
              <p className="font-medium text-white">Acceso privado</p>
              <p className="text-xs text-slate-300 mt-1">Credenciales cifradas en servidor</p>
            </div>
            <div>
              <p className="font-medium text-white">Control mensual</p>
              <p className="text-xs text-slate-300 mt-1">Presupuestos y alertas</p>
            </div>
            <div>
              <p className="font-medium text-white">Reportes reales</p>
              <p className="text-xs text-slate-300 mt-1">Descarga en PDF y Excel</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 xl:px-24 bg-white">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden mb-8">
            <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Caudal
            </span>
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
                  {mode === 'claim_admin' && `Activar usuario «${adminName}»`}
                  {mode === 'login' && 'Inicia sesión en tu cuenta'}
                  {mode === 'register' && 'Crea una cuenta nueva'}
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  {mode === 'claim_admin' &&
                    `Primer acceso: define la contraseña para el usuario «${adminName}». Quedará cifrada en el servidor y este paso se bloqueará automáticamente.`}
                  {mode === 'login' &&
                    'Ingresa tu usuario y contraseña para acceder a tus registros financieros.'}
                  {mode === 'register' &&
                    'Crea tu propio usuario y contraseña para mantener tus finanzas privadas.'}
                </p>
              </div>

              {/* Mode Switcher */}
              <div
                className={`grid gap-1 p-1 bg-slate-100 rounded-lg ${
                  showClaimTab ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {showClaimTab && (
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
                )}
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
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Crear cuenta
                </button>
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

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Nombre visible
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ej. María Torres"
                      maxLength={80}
                      required
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>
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
                        placeholder={mode === 'login' ? 'Ej. admin' : 'Ej. miusuario'}
                        required
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    {mode === 'claim_admin' ? 'Elige tu contraseña' : 'Contraseña'}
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

                {(mode === 'register' || mode === 'claim_admin') && (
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
                    : mode === 'login'
                    ? 'Ingresar'
                    : 'Crear cuenta e ingresar'}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink-0 mx-3 text-xs text-slate-400">o sincroniza en la nube con</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continuar con Google
              </button>

              <p className="text-xs text-slate-400 text-center pt-1">
                Solo tú puedes consultar y gestionar tus registros financieros.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
