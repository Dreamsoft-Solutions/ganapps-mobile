import * as SecureStore from 'expo-secure-store';
import type { HeldTicket, TicketCredential } from '@/types/ticketing.types';

const ACCESS_TOKEN_KEY = 'ganapps_access_token';
const REFRESH_TOKEN_KEY = 'ganapps_refresh_token';
const EXPIRES_AT_KEY = 'ganapps_expires_at';
/** Index of stored ticket passes: secure storage cannot list its keys, and sign-out must find them all. */
const TICKET_PASS_IDS_KEY = 'ganapps_ticket_pass_ids';
const ticketPassKey = (ticketId: string): string => `ganapps_ticket_pass_${ticketId}`;

/** What the e-ticket screen needs without signal: the ticket as last seen and its door-code secret. */
export interface TicketPass {
  ticket: HeldTicket;
  credential: TicketCredential;
  /** The holder's name as shown at the door; the profile is not loaded without signal. */
  holder: string;
}

async function readTicketPassIds(): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(TICKET_PASS_IDS_KEY);
  const ids: unknown = raw ? JSON.parse(raw) : [];
  return Array.isArray(ids) ? ids.filter((id: unknown): id is string => typeof id === 'string') : [];
}

/**
 * Encrypted token storage backed by expo-secure-store.
 *
 * Stores access token, refresh token, and expiry timestamp
 * in the device keychain (iOS) / keystore (Android).
 */
export const secureStorage = {
  async setTokens(accessToken: string, refreshToken: string, expiresIn: number): Promise<void> {
    const expiresAt = Date.now() + expiresIn * 1000;
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
    await SecureStore.setItemAsync(EXPIRES_AT_KEY, String(expiresAt));
  },

  async getAccessToken(): Promise<string | null> {
    return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  },

  async getRefreshToken(): Promise<string | null> {
    return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  },

  async getExpiresAt(): Promise<number | null> {
    const value = await SecureStore.getItemAsync(EXPIRES_AT_KEY);
    return value ? Number(value) : null;
  },

  /** Clears the session and every ticket pass, so the next account on this phone cannot show them. */
  async clearTokens(): Promise<void> {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    await SecureStore.deleteItemAsync(EXPIRES_AT_KEY);
    for (const id of await readTicketPassIds()) await SecureStore.deleteItemAsync(ticketPassKey(id));
    await SecureStore.deleteItemAsync(TICKET_PASS_IDS_KEY);
  },

  async getTicketPass(ticketId: string): Promise<TicketPass | null> {
    const raw = await SecureStore.getItemAsync(ticketPassKey(ticketId));
    return raw ? (JSON.parse(raw) as TicketPass) : null;
  },

  async setTicketPass(pass: TicketPass): Promise<void> {
    const ids = await readTicketPassIds();
    if (!ids.includes(pass.ticket.id))
      await SecureStore.setItemAsync(TICKET_PASS_IDS_KEY, JSON.stringify([...ids, pass.ticket.id]));
    await SecureStore.setItemAsync(ticketPassKey(pass.ticket.id), JSON.stringify(pass));
  },

  /** Forgets a ticket that left this account (sent to a friend, or no longer found). */
  async removeTicketPass(ticketId: string): Promise<void> {
    await SecureStore.deleteItemAsync(ticketPassKey(ticketId));
    const ids = await readTicketPassIds();
    await SecureStore.setItemAsync(
      TICKET_PASS_IDS_KEY,
      JSON.stringify(ids.filter((id: string): boolean => id !== ticketId)),
    );
  },
};
