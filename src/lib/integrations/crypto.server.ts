import "server-only";
import { open, seal } from "./secret-box";

/**
 * Encrypts connection tokens before they're stored. The key lives only in the server's
 * environment (INTEGRATION_ENCRYPTION_KEY: 32 random bytes, base64), never in the
 * database, so a database leak alone doesn't expose tokens.
 */
function key(): Buffer {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY;
  if (!raw) throw new Error("INTEGRATION_ENCRYPTION_KEY is not set");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("INTEGRATION_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return k;
}

export function isEncryptionConfigured(): boolean {
  try {
    key();
    return true;
  } catch {
    return false;
  }
}

export const encryptSecret = (plain: string) => seal(plain, key());
export const decryptSecret = (sealed: string) => open(sealed, key());
