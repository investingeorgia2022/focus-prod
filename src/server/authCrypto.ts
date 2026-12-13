import crypto from 'node:crypto';

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32);
let warnedEphemeralDevSecret = false;

const KNOWN_WEAK_SECRET_FRAGMENTS = [
  'changeme',
  'replace',
  'your-secret',
  'your_secret',
  'my_auth_session_secret',
  'my-session-secret',
  'auth_session_secret',
  'session_secret',
  'default-secret',
  'default_secret',
  'placeholder',
  'insecure',
  '123456',
  'password',
  'focusdemo',
  'example',
];

export function validateAuthSessionSecret(raw: string | undefined): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'AUTH_SESSION_SECRET is missing.' };
  }
  if (trimmed.length < 32) {
    return {
      valid: false,
      reason: 'AUTH_SESSION_SECRET must be at least 32 characters long.',
    };
  }
  const lower = trimmed.toLowerCase();
  if (KNOWN_WEAK_SECRET_FRAGMENTS.some((frag) => lower.includes(frag))) {
    return {
      valid: false,
      reason: 'AUTH_SESSION_SECRET cannot use a placeholder or predictable value.',
    };
  }
  const uniqueChars = new Set(trimmed).size;
  if (uniqueChars < 8) {
    return {
      valid: false,
      reason: 'AUTH_SESSION_SECRET has insufficient entropy (too few distinct characters).',
    };
  }
  return { valid: true };
}

export function assertAuthConfiguration(): void {
  const configured = process.env.AUTH_SESSION_SECRET;
  const isProd = process.env.NODE_ENV === 'production';

  if (configured !== undefined && configured.trim() !== '') {
    const check = validateAuthSessionSecret(configured);
    if (!check.valid) {
      throw new Error(`Fatal auth configuration error: ${check.reason}`);
    }
    return;
  }

  if (isProd) {
    throw new Error(
      'Fatal auth configuration error: AUTH_SESSION_SECRET must be configured with at least 32 high-entropy characters when NODE_ENV=production.'
    );
  }

  if (!warnedEphemeralDevSecret) {
    warnedEphemeralDevSecret = true;
    console.warn(
      '[FOCUS Auth] AUTH_SESSION_SECRET is not set; using an ephemeral in-memory development key (sessions will reset on restart).'
    );
  }
}

export function isDevPreviewAuthEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEV_PREVIEW_AUTH === 'true';
}

function getSigningSecret(): Buffer {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (configured) {
    const check = validateAuthSessionSecret(configured);
    if (!check.valid) {
      throw new Error(`Fatal auth configuration error: ${check.reason}`);
    }
    return Buffer.from(configured, 'utf8');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Fatal auth configuration error: AUTH_SESSION_SECRET is required in production.'
    );
  }
  return EPHEMERAL_DEV_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  message?: string;
} {
  if (typeof password !== 'string' || password.length < 8) {
    return {
      valid: false,
      message: 'Password must be at least 8 characters long and include both letters and numbers.',
    };
  }
  if (password.length > 128) {
    return {
      valid: false,
      message: 'Password cannot exceed 128 characters.',
    };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      message: 'Password must include at least one letter and one number.',
    };
  }
  return { valid: true };
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateNumericCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOpaqueSecret(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function verifyOpaqueSecret(candidate: string, expectedHash: string): boolean {
  if (!candidate || !expectedHash) return false;
  const actualHash = hashOpaqueSecret(candidate);
  const a = Buffer.from(actualHash, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface SignedTokenPayload {
  readonly sid: string;
  readonly userId: string;
  readonly organizationId: string;
  readonly domain: 'school' | 'work' | 'platform';
  readonly role: string;
  readonly exp: number;
}

export function signAuthToken(
  payload: Omit<SignedTokenPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 7
): string {
  const fullPayload: SignedTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): SignedTokenPayload | null {
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return null;
  const encoded = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!encoded || !providedSig) return null;

  let expectedSig: string;
  try {
    expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');
  } catch {
    return null;
  }

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedTokenPayload;
    if (
      !parsed ||
      typeof parsed.sid !== 'string' ||
      parsed.sid.length < 8 ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.organizationId !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const ACCESS_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function normalizeAccessCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function generateReadableAccessCode(prefix: string): string {
  const cleanPrefix = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CODE';
  const seg = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i += 1) {
      out += ACCESS_CODE_ALPHABET[crypto.randomInt(0, ACCESS_CODE_ALPHABET.length)]!;
    }
    return out;
  };
  return `${cleanPrefix}-${seg(4)}-${seg(4)}`;
}

function getOpaqueCipherKey(): Buffer {
  return crypto
    .createHash('sha256')
    .update(Buffer.concat([Buffer.from('focus-opaque-cipher-v1:', 'utf8'), getSigningSecret()]))
    .digest();
}

export function encryptOpaqueSecret(plaintext: string): string {
  const key = getOpaqueCipherKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptOpaqueSecret(payload: string | undefined | null): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const [, ivHex, tagHex, cipherHex] = parts;
  if (!ivHex || !tagHex || !cipherHex) return null;
  try {
    const key = getOpaqueCipherKey();
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(cipherHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

// ============================================================================
// RFC 6238 TOTP Multi-Factor Authentication (Zero external dependencies)
// ============================================================================

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]!;
  }
  return output;
}

export function base32Decode(encoded: string): Buffer {
  const clean = encoded.trim().toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error('Invalid Base32 TOTP secret.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(numBytes = 20): string {
  return base32Encode(crypto.randomBytes(numBytes));
}

export function buildTotpUri(params: {
  issuer: string;
  accountEmail: string;
  secret: string;
}): string {
  const issuer = encodeURIComponent(params.issuer);
  const label = encodeURIComponent(`${params.issuer}:${params.accountEmail}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(params.secret)}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpCode(secret: string, timestampMs = Date.now(), periodSec = 30): string {
  const key = base32Decode(secret);
  const step = Math.floor(timestampMs / 1000 / periodSec);
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  counter.writeUInt32BE(step >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secret: string,
  candidateCode: string,
  options?: { timestampMs?: number; windowSteps?: number; lastUsedStep?: number; periodSec?: number }
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const clean = candidateCode.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) {
    return { valid: false };
  }
  const timestampMs = options?.timestampMs ?? Date.now();
  const periodSec = options?.periodSec ?? 30;
  const windowSteps = options?.windowSteps ?? 1;
  const currentStep = Math.floor(timestampMs / 1000 / periodSec);

  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expected = generateTotpCode(secret, step * periodSec * 1000, periodSec);
    const a = Buffer.from(clean, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      if (typeof options?.lastUsedStep === 'number' && step <= options.lastUsedStep) {
        return { valid: false, matchedStep: step, replayed: true };
      }
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false };
}

export function generateMfaBackupCodes(count = 8): {
  plaintextCodes: string[];
  codeHashes: string[];
} {
  const plaintextCodes: string[] = [];
  const codeHashes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = generateReadableAccessCode('MFA').replace(/^MFA-/, '');
    plaintextCodes.push(raw);
    codeHashes.push(hashOpaqueSecret(normalizeAccessCode(raw)));
  }
  return { plaintextCodes, codeHashes };
}

