import { loadDevice } from '@repo/db';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { isAdmin, useMe } from '../lib/me.ts';

// Decides where to go: admins to Live, employees to Today, a registered phone to its PIN,
// anyone else to sign in.
export const Route = createFileRoute('/')({ component: Home });

function Home() {
  const me = useMe();
  if (me.isPending) {
    return <div className="flex min-h-dvh items-center justify-center bg-canvas text-ink-2">Loading…</div>;
  }
  if (me.data) return <Navigate to={isAdmin(me.data) ? '/admin/live' : '/today'} replace />;
  if (loadDevice()) return <Navigate to="/pin" replace />;
  if (localStorage.getItem('hazri.pendingCode')) return <Navigate to="/join" replace />;
  return <Navigate to="/login" replace />;
}
