import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { ensureUserProfile, updateUserProfile } from '../lib/financeService';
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
  onLocalAuthSuccess: (user: LocalUser, initialWorkspace?: LocalWorkspaceData) => void;
}

const AUTH_IMAGE_PATH = authEditorialImg;

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'El ingreso con correo y contraseña aún no está activado en Firebase. Actívalo en Firebase Console → Authentication → Sign-in method → Correo electrónico/contraseña.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos. Verifica tus datos e intenta nuevamente.';
    case 'auth/invalid-email':
      return 'Ingresa un correo electrónico válido.';
    case 'auth/email-already-in-use':
      return 'Este correo ya tiene una cuenta registrada. Inicia sesión o recupera tu contraseña.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/user-disabled':
      return 'Esta cuenta ha sido deshabilitada por el administrador.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Espera unos minutos o usa «¿Olvidaste tu contraseña?».';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet para conectar con Firebase. Revisa tu red e intenta de nuevo.';
    default:
      return 'No se pudo completar el acceso con Firebase. Intenta nuevamente.';
  }
}

export function AuthScreen({ onLocalAuthSuccess }: AuthScreenProps) {
  // Primary Firebase Email & Password auth state
  const [fbMode, setFbMode] = useState<'login' | 'register' | 'reset'>('login');
  const [fbName, setFbName] = useState('');
  const [fbEmail, setFbEmail] = useState('');
  const [fbPassword, setFbPassword] = useState('');
  const [fbConfirmPassword, setFbConfirmPassword] = useState('');
  const [showFbPassword, setShowFbPassword] = useState(false);
  const [fbLoading, setFbLoading] = useState(false);

  // Secondary collapsed local-device auth state
  const [showLocalSection, setShowLocalSection] = useState(false);
  const [authStatus, setAuthStatus] = useState<LocalAuthStatus | null>(null);
  const [localMode, setLocalMode] = useState<'claim_admin' | 'login'>('login');
  const [localDisplayName, setLocalDisplayName] = useState('');
  const [localUsername, setLocalUsername] = useState('');
  const [localPassword, setLocalPassword] = useState('');
  const [localConfirmPassword, setLocalConfirmPassword] = useState('');
  const [showLocalPassword, setShowLocalPassword] = useState(false);
  const [localLoading, setLocalLoading] = useState(false);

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
          setLocalMode('claim_admin');
          setLocalUsername(status.adminUsername);
        } else {
          setLocalMode('login');
        }
      })
      .catch(() => {
        if (active) setLocalMode('login');
      });
    return () => {
      active = false;
    };
  }, []);

  const showClaimTab = Boolean(authStatus && !authStatus.adminClaimed && !authStatus.envConfigured);
  const adminName = authStatus?.adminUsername || 'admin';

  const handleFirebaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanEmail = fbEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    if (fbMode === 'reset') {
      setFbLoading(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setNotice(
          'Si el correo está registrado, enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada o correo no deseado.'
        );
        setFbMode('login');
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setFbLoading(false);
      }
      return;
    }

    if (fbPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (fbMode === 'register') {
      const cleanName = fbName.trim();
      if (!cleanName) {
        setError('Ingresa el nombre de la persona.');
        return;
      }
      if (fbPassword !== fbConfirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }

      setFbLoading(true);
      try {
        const safeName = cleanName.slice(0, 80);
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, fbPassword);
        await updateProfile(cred.user, { displayName: safeName });
        const profile = await ensureUserProfile(cred.user);
        if (profile.displayName !== safeName) {
          await updateUserProfile(cred.user.uid, {
            displayName: safeName,
            currency: profile.currency || 'PEN',
            monthlyIncomeGoal: profile.monthlyIncomeGoal || 0,
          });
        }
      } catch (err) {
        setError(mapFirebaseAuthError(err));
      } finally {
        setFbLoading(false);
      }
      return;
    }

    setFbLoading(true);
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, fbPassword);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setFbLoading(false);
    }
  };

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (localMode === 'claim_admin') {
      if (localPassword.length < 4) {
        setError('La contraseña debe tener al menos 4 caracteres.');
        return;
      }
      if (localPassword !== localConfirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
      setLocalLoading(true);
      try {
        const res = await claimAdminAccount(
          localPassword,
          localDisplayName.trim() || 'Administrador'
        );
        onLocalAuthSuccess(res.user, res.workspace);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo configurar el usuario admin.');
      } finally {
        setLocalLoading(false);
      }
      return;
    }

    const cleanUser = localUsername.trim();
    if (!cleanUser) {
      setError('Ingresa tu nombre de usuario local.');
      return;
    }
    if (localPassword.length < 4) {
      setError('La contraseña debe tener al menos 4 caracteres.');
      return;
    }

    setLocalLoading(true);
    try {
      const res = await loginLocalAccount(cleanUser, localPassword);
      onLocalAuthSuccess(res.user, res.workspace);
    } catch (err: unknown) {
      const apiErr = err as Error & { code?: string };
      if (apiErr.code === 'ADMIN_NOT_CLAIMED') {
        setLocalMode('claim_admin');
        setLocalConfirmPassword('');
      }
      setError(apiErr.message || 'No se pudo iniciar sesión.');
    } finally {
      setLocalLoading(false);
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
              <p className="font-medium text-white">Nube Firebase</p>
              <p className="text-xs text-slate-300 mt-1">Sincronizado entre PC y celular</p>
            </div>
            <div>
              <p className="font-medium text-white">Reportes reales</p>
              <p className="text-xs text-slate-300 mt-1">Descarga en Excel y PDF</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 xl:px-24 bg-white">
        <div className="w-full max-w-md mx-auto space-y-6">
          <div className="lg:hidden mb-4 flex items-center justify-between gap-3">
            <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Caudal
            </span>
            <PWAInstallButton compact />
          </div>

          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
              {fbMode === 'register'
                ? 'Crear cuenta'
                : fbMode === 'reset'
                ? 'Recuperar contraseña'
                : 'Inicia sesión en tu reporte'}
            </h2>
            <p className="text-sm text-slate-500 mt-1.5">
              {fbMode === 'register'
                ? 'Crea tu cuenta con correo y contraseña. Una vez registrada, quedará pendiente hasta que el administrador la autorice.'
                : fbMode === 'reset'
                ? 'Ingresa tu correo y te enviaremos un enlace para definir una nueva contraseña.'
                : 'Ingresa con tu correo electrónico y contraseña para ver tu reporte financiero sincronizado en tiempo real.'}
            </p>
          </div>

          {/* Mode Switcher: Login / Register */}
          {fbMode !== 'reset' && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setFbMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  fbMode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setFbMode('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  fbMode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Crear cuenta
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

          {/* Primary Firebase Email & Password Form */}
          <form onSubmit={handleFirebaseSubmit} className="space-y-4">
            {fbMode === 'register' && (
              <div>
                <label htmlFor="fb-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nombre completo
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="fb-name"
                    type="text"
                    maxLength={80}
                    required
                    value={fbName}
                    onChange={(e) => setFbName(e.target.value)}
                    placeholder="Ej. María López"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="fb-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="fb-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={fbEmail}
                  onChange={(e) => setFbEmail(e.target.value)}
                  placeholder="usuario@ejemplo.com"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            </div>

            {fbMode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="fb-password" className="block text-xs font-medium text-slate-700">
                    Contraseña
                  </label>
                  {fbMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFbMode('reset');
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="fb-password"
                    type={showFbPassword ? 'text' : 'password'}
                    autoComplete={fbMode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    value={fbPassword}
                    onChange={(e) => setFbPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFbPassword((v) => !v)}
                    aria-label={showFbPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showFbPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {fbMode === 'register' && (
              <div>
                <label htmlFor="fb-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Confirmar contraseña
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="fb-confirm"
                    type={showFbPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={fbConfirmPassword}
                    onChange={(e) => setFbConfirmPassword(e.target.value)}
                    placeholder="Repite la contraseña"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={fbLoading || localLoading}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {fbLoading
                ? 'Conectando con Firebase...'
                : fbMode === 'register'
                ? 'Crear cuenta e ingresar'
                : fbMode === 'reset'
                ? 'Enviar enlace de recuperación'
                : 'Ingresar a mi reporte'}
            </button>

            {fbMode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setFbMode('login');
                  setError(null);
                  setNotice(null);
                }}
                className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Volver a iniciar sesión
              </button>
            )}

            <p className="flex items-center justify-center gap-1.5 text-xs text-emerald-700 font-medium pt-0.5">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span>Sincronización privada con Firebase (PC y Android)</span>
            </p>
          </form>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Cada cuenta tiene su propio reporte financiero privado en Firebase Firestore. Ningún otro usuario puede ver tu información.
              </span>
            </div>

            {/* Collapsible Local Device Access Fallback */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setShowLocalSection((v) => !v);
                  setError(null);
                  setNotice(null);
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-50 text-xs font-medium text-slate-600 cursor-pointer"
              >
                <span>Acceso local en este dispositivo (sin nube)</span>
                {showLocalSection ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showLocalSection && (
                <div className="p-4 border-t border-slate-200 space-y-3 bg-white">
                  {showClaimTab && (
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setLocalMode('claim_admin');
                          setLocalUsername(adminName);
                          setError(null);
                        }}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md cursor-pointer ${
                          localMode === 'claim_admin'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        Activar {adminName}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLocalMode('login');
                          setError(null);
                        }}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md cursor-pointer ${
                          localMode === 'login'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        Usuario local
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleLocalSubmit} className="space-y-3">
                    {localMode === 'claim_admin' ? (
                      <>
                        <input
                          type="text"
                          value={adminName}
                          disabled
                          className="w-full px-3 py-2 text-xs font-mono-num border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                        />
                        <input
                          type="text"
                          maxLength={80}
                          value={localDisplayName}
                          onChange={(e) => setLocalDisplayName(e.target.value)}
                          placeholder="Nombre visible (opcional)"
                          className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                        />
                      </>
                    ) : (
                      <input
                        type="text"
                        autoComplete="username"
                        value={localUsername}
                        onChange={(e) => setLocalUsername(e.target.value)}
                        placeholder="Usuario local (ej. admin)"
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    )}

                    <div className="relative">
                      <input
                        type={showLocalPassword ? 'text' : 'password'}
                        value={localPassword}
                        onChange={(e) => setLocalPassword(e.target.value)}
                        placeholder="Contraseña local (mín. 4 caracteres)"
                        required
                        className="w-full pl-3 pr-9 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLocalPassword((v) => !v)}
                        aria-label={showLocalPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showLocalPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {localMode === 'claim_admin' && (
                      <input
                        type={showLocalPassword ? 'text' : 'password'}
                        value={localConfirmPassword}
                        onChange={(e) => setLocalConfirmPassword(e.target.value)}
                        placeholder="Confirmar contraseña local"
                        required
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      />
                    )}

                    <button
                      type="submit"
                      disabled={localLoading || fbLoading}
                      className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                    >
                      {localLoading
                        ? 'Verificando...'
                        : localMode === 'claim_admin'
                        ? `Activar ${adminName} local`
                        : 'Ingresar en modo local'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
