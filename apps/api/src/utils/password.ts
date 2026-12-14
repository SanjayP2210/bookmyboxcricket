import { argon2id, hash, verify, type HashOptions } from 'argon2';
import { generateToken } from './tokens.js';

/** Argon2id with OWASP's recommended minimum cost (19 MiB, 2 iterations, 1 lane). */
const HASH_OPTIONS: HashOptions = { type: argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, HASH_OPTIONS);
}

let dummyHash: Promise<string> | undefined;

/**
 * Verifies a password. With no stored hash (unknown email, or a password not yet set) it still runs a full
 * verification against a throwaway hash, so response time does not reveal whether an account exists.
 */
export async function verifyPassword(storedHash: string | null | undefined, password: string): Promise<boolean> {
  if (!storedHash) {
    dummyHash ??= hashPassword(generateToken());
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}
