// Supabase client and typed queries. The only package that imports @supabase/*.
export { createDb, friendly, FriendlyError, type Db } from './client.ts';
export { readDbConfig, type DbConfig } from './env.ts';
export * from './contracts.ts';
export * from './auth.ts';
export { copyText, inHazriApp, phoneStorage } from './storage.ts';
export * from './data.ts';
