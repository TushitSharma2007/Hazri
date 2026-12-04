import { createDb, readDbConfig } from '@repo/db';

/** The app's one database client. Screens import this, never the Supabase SDK. */
export const db = createDb(readDbConfig(import.meta.env));
