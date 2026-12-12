import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import type { TicketCredential } from '@/types/ticketing.types';

/** SHA-256 block size in bytes; the HMAC key is padded to it. */
const SHA256_BLOCK = 64;

/** Decodes the server's base64url secret into bytes. */
function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64: string = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), (char: string): number => char.charCodeAt(0));
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes));
}

/** HMAC-SHA256 (RFC 2104); expo-crypto has the hash but no HMAC. */
async function hmacSha256(
  key: Uint8Array<ArrayBuffer>,
  message: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const block = new Uint8Array(SHA256_BLOCK);
  block.set(key.length > SHA256_BLOCK ? await sha256(key) : key);
  const inner = new Uint8Array(SHA256_BLOCK + message.length);
  const outer = new Uint8Array(SHA256_BLOCK + 32);
  for (let index = 0; index < SHA256_BLOCK; index += 1) {
    inner[index] = block[index] ^ 0x36;
    outer[index] = block[index] ^ 0x5c;
  }
  inner.set(message, SHA256_BLOCK);
  outer.set(await sha256(inner), SHA256_BLOCK);
  return sha256(outer);
}

/** The 30-second step a time falls in. */
export function ticketCodeStep(credential: TicketCredential, nowMs: number): number {
  return Math.floor(nowMs / 1000 / credential.periodSeconds);
}

/**
 * The QR value for one step, generated on the phone so it works without signal. Mirrors the server's
 * `ticketCode`: `gt1.<ticketId>.<version>.<8 digits>`.
 */
export async function ticketDoorQr(credential: TicketCredential, step: number): Promise<string> {
  const message: Uint8Array<ArrayBuffer> = new TextEncoder().encode(
    `${credential.ticketId}.${credential.version}.${step}`,
  );
  const mac: Uint8Array<ArrayBuffer> = await hmacSha256(base64UrlToBytes(credential.secret), message);
  const offset: number = mac[mac.length - 1] & 0x0f;
  const value: number =
    ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  const code: string = String(value % 10 ** credential.digits).padStart(credential.digits, '0');
  return `gt1.${credential.ticketId}.${credential.version}.${code}`;
}
