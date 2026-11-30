export const INTERNAL_USERNAME_DOMAIN = 'caudal.user';
const INTERNAL_SUFFIX = `@${INTERNAL_USERNAME_DOMAIN}`;
const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface NormalizedIdentifier {
  authEmail: string;
  displayIdentifier: string;
  isUsername: boolean;
}

export function normalizeLoginIdentifier(raw: string): NormalizedIdentifier {
  const trimmed = (raw || '').trim().toLowerCase();
  if (!trimmed) {
    throw new Error('Ingresa tu usuario o correo electrónico.');
  }

  if (trimmed.includes('@')) {
    if (!EMAIL_REGEX.test(trimmed) || trimmed.length > 160) {
      throw new Error('Ingresa un correo electrónico válido.');
    }
    if (trimmed.endsWith(INTERNAL_SUFFIX)) {
      const uname = trimmed.slice(0, -INTERNAL_SUFFIX.length);
      return {
        authEmail: trimmed,
        displayIdentifier: uname,
        isUsername: true,
      };
    }
    return {
      authEmail: trimmed,
      displayIdentifier: trimmed,
      isUsername: false,
    };
  }

  const cleanUsername = trimmed.replace(/^@+/, '');
  if (!USERNAME_REGEX.test(cleanUsername)) {
    throw new Error(
      'El usuario debe tener entre 3 y 32 caracteres (solo letras, números, punto, guion o guion bajo, sin espacios).'
    );
  }

  return {
    authEmail: `${cleanUsername}${INTERNAL_SUFFIX}`,
    displayIdentifier: cleanUsername,
    isUsername: true,
  };
}

export function isInternalUsernameEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase().endsWith(INTERNAL_SUFFIX));
}

export function formatAccountIdentifier(email?: string | null): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.endsWith(INTERNAL_SUFFIX)) {
    return `@${clean.slice(0, -INTERNAL_SUFFIX.length)}`;
  }
  return clean;
}

export function formatRawLoginValue(email?: string | null): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.endsWith(INTERNAL_SUFFIX)) {
    return clean.slice(0, -INTERNAL_SUFFIX.length);
  }
  return clean;
}
