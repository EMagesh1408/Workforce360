import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import bcrypt from 'bcryptjs';

/**
 * Password hashing.
 *
 * New passwords use scrypt from Node's crypto module: memory-hard, implemented
 * natively, and run on libuv's thread pool so parallel hashing (adding a team
 * of people, or concurrent logins) actually scales across cores. The previous
 * pure-JS bcryptjs cost-12 hash took ~650ms of blocked event loop per password.
 *
 * Existing bcrypt hashes (`$2a$`/`$2b$`/`$2y$`) still verify, and are upgraded
 * to scrypt on the next successful sign-in. The stored format carries its own
 * parameters so the cost can be raised later without breaking old hashes:
 *   scrypt$<N>$<r>$<p>$<salt base64url>$<key base64url>
 */

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const MAX_MEM = 64 * 1024 * 1024;

// Compared against when the email is unknown, so both cases take the same time.
// Pre-computed at the current cost so importing this module never hashes.
// Its plaintext was random and discarded, so no guessable password matches it.
export const DUMMY_PASSWORD_HASH =
  'scrypt$32768$8$1$d0SMiFIge6WiPyhQP5HY_w$4x2wQDaqiK6Zz-Xipku0Yjd41T2TbT4ukpmlvrtjPUg_Tg2LzysHjDi6drgN8OeuvGUd0geQzoVFVHXbcH_Png';

function scryptAsync(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** True for an old bcryptjs hash that still needs verifying with bcrypt. */
export const isLegacyHash = (stored: string) => stored.startsWith('$2');

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: MAX_MEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  if (isLegacyHash(stored)) {
    try {
      return await bcrypt.compare(password, stored);
    } catch {
      return false;
    }
  }
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0)) return false;
  // Stored hashes are server-controlled, but keep a corrupt row from asking
  // scrypt() for gigabytes of memory.
  if (N > 131072 || r > 16 || p > 8) return false;
  try {
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (!salt.length || !expected.length) return false;
    const key = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: Math.max(MAX_MEM, 128 * N * r + 1024 * 1024),
    });
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}
