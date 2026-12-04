import { getMe, type Me } from '@repo/db';
import { useQuery } from '@tanstack/react-query';
import { db } from './db.ts';

export function useMe() {
  return useQuery<Me | null>({ queryKey: ['me'], queryFn: () => getMe(db), staleTime: 60_000 });
}

export function isAdmin(me: Me | null | undefined): boolean {
  return me?.role === 'owner' || me?.role === 'admin';
}
