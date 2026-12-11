import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@repo/types';
import type { DbConfig } from './env.ts';
import { phoneStorage } from './storage.ts';

export type Db = SupabaseClient<Database>;

/** The one place a Supabase client is created. Feature code receives a `Db`, never the SDK. */
export function createDb(config: DbConfig): Db {
  return createClient<Database>(config.url, config.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'hazri.auth', storage: phoneStorage },
  });
}

/** SQL arguments that accept NULL are typed as non-null by the generator. */
export function nullable<T>(value: T | null | undefined): T {
  return value as T;
}

export class FriendlyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FriendlyError';
  }
}

/** Turns a database error into a sentence for the screen. */
export function friendly(error: { message: string; code?: string; hint?: string | null }): FriendlyError {
  // The lock's own words say what to do (call support), so they reach the screen.
  if (error.hint === 'subscription_locked') return new FriendlyError(error.message);
  if (error.code === '42501') return new FriendlyError('You are not allowed to do that.');
  if (error.code === '23505') return new FriendlyError('That already exists.');
  if (/fetch|network/i.test(error.message)) {
    return new FriendlyError('No internet. Check your connection and try again.');
  }
  return new FriendlyError(error.message);
}
