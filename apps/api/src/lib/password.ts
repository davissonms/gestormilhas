/**
 * Password hashing (D-09). argon2id via @node-rs/argon2 (pure Rust, no native build).
 *
 * Parameters mirror libsodium INTERACTIVE defaults — ~50ms on commodity hardware.
 */
import { hash, verify } from '@node-rs/argon2';

// Algorithm enum is `const enum` — incompatible with isolatedModules.
// Numeric value: Argon2id === 2 (verified in @node-rs/argon2 source).
const ARGON2ID = 2 as const;

const HASH_OPTS = {
  algorithm: ARGON2ID as unknown as undefined, // typed as enum at API; numeric at runtime
  memoryCost: 19456, // KiB
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, HASH_OPTS);
}

export async function verifyPassword(plain: string, hashStr: string): Promise<boolean> {
  try {
    return await verify(hashStr, plain);
  } catch {
    return false;
  }
}
