import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { normalizeLoginIdentifier } from '../lib/authIdentifier';
import { ensureUserProfile, updateUserProfile } from '../lib/financeService';
import { LocalUser, LocalWorkspaceData } from '../lib/localApi';

import authEditorialImg from '../assets/images/auth_finance_editorial_1795884677150.jpg';
import { PWAInstallButton } from './PWAInstallButton';
import { TextScaleControl } from './TextScaleControl';
import { ThemePaletteControl } from './ThemePaletteControl';

interface AuthScreenProps {
  onLocalAuthSuccess?: (user: LocalUser, initialWorkspace?: LocalWorkspaceData) => void;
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
      return 'Usuario/correo o contraseña incorrectos. Verifica tus datos e intenta nuevamente.';
    case 'auth/invalid-email':
      return 'Ingresa un usuario o correo electrónico válido.';
    case 'auth/email-already-in-use':
      return 'Este usuario o correo ya tiene una cuenta registrada. Inicia sesión o prueba otro.';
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

export function AuthScreen(_props: AuthScreenProps) {
  const [fbMode, setFbMode] = useState<'login' | 'register' | 'reset'>('login');
  const [fbName, setFbName] = useState('');
  const [fbEmail, setFbEmail] = useState('');
  const [fbPassword, setFbPassword] = useState('');
  const [fbConfirmPassword, setFbConfirmPassword] = useState('');
  const [showFbPassword, setShowFbPassword] = useState(false);
  const [fbLoading, setFbLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const handleFirebaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    let normalized;
    try {
      normalized = normalizeLoginIdentifier(fbEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ingresa un usuario o correo válido.');
      return;
    }

    if (fbMode === 'reset') {
      if (normalized.isUsername) {
        setError(
          'La recuperación por correo solo aplica a cuentas registradas con un correo real. Si ingresas con usuario corto (ej. rcervantes), comunícate con el administrador.'
        );
        return;
      }
      setFbLoading(true);
      try {
        await sendPasswordResetEmail(auth, normalized.authEmail);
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
        const cred = await createUserWithEmailAndPassword(auth, normalized.authEmail, fbPassword);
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
      await signInWithEmailAndPassword(auth, normalized.authEmail, fbPassword);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setFbLoading(false);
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
          <div className="lg:hidden mb-4 flex items-center justify-between gap-2">
            <span className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Caudal
            </span>
            <div className="flex items-center gap-2">
              <ThemePaletteControl compact />
              <TextScaleControl compact />
              <PWAInstallButton compact />
            </div>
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
                ? 'Crea tu cuenta con usuario (ej. rcervantes) o correo y contraseña. Quedará pendiente hasta que el administrador la autorice.'
                : fbMode === 'reset'
                ? 'Ingresa el correo electrónico de tu cuenta y te enviaremos un enlace para definir una nueva contraseña.'
                : 'Ingresa con tu usuario o correo electrónico y contraseña para ver tu reporte financiero.'}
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
                {fbMode === 'reset' ? 'Correo electrónico' : 'Usuario o correo electrónico'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="fb-email"
                  type={fbMode === 'reset' ? 'email' : 'text'}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={fbEmail}
                  onChange={(e) => setFbEmail(e.target.value)}
                  placeholder={
                    fbMode === 'reset'
                      ? 'usuario@ejemplo.com'
                      : 'Ej. rcervantes o correo@ejemplo.com'
                  }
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
              disabled={fbLoading}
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
        </div>
      </div>
    </div>
  );
}
