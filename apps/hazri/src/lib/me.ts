import { getMe, type Me } from '@repo/db';
import { useQuery } from '@tanstack/react-query';
import { db } from './db.ts';

export function useMe() {
  // A failed check (no internet as the phone wakes) is retried quietly and again when the phone
  // comes back online or the app is reopened; it never counts as signed out (see getMe).
  return useQuery<Me | null>({
    queryKey: ['me'],
    queryFn: () => getMe(db),
    staleTime: 60_000,
    retry: 1,
    retryDelay: 2000,
    // Admins are asked again every 5 minutes, so a screen left open locks, and unlocks after
    // renewal, by itself.
    refetchInterval: (query) =>
      query.state.status === 'error' ? 10_000 : isAdmin(query.state.data) ? 5 * 60_000 : false,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
}

export function isAdmin(me: Me | null | undefined): boolean {
  return me?.role === 'owner' || me?.role === 'admin';
}
