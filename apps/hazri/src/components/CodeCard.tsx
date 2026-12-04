import { formatCode, whatsappLink, type JoinCode } from '@repo/db';
import { Button, Icon } from '@repo/ui';
import { Copy, MessageCircle } from 'lucide-react';
import { istTime } from '../lib/format.ts';

/** A fresh join code with "Send on WhatsApp" (wa.me link: app URL + code + 3 steps). */
export function CodeCard({ code, name, phone, business }: { code: JoinCode; name: string; phone: string | null | undefined; business: string }) {
  const link = whatsappLink({ phone, name, code: code.code, appUrl: window.location.origin, business });
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{name}</p>
          <p className="num text-xs text-ink-2">Valid till {istTime(code.expires_at)} · once</p>
        </div>
        <p className="num font-display text-xl font-semibold tracking-wider">{formatCode(code.code)}</p>
      </div>
      <div className="flex gap-2">
        <Button asChild variant="accent" className="flex-1">
          <a href={link} target="_blank" rel="noreferrer">
            <Icon icon={MessageCircle} size={18} /> Send on WhatsApp
          </a>
        </Button>
        <Button
          variant="secondary"
          aria-label="Copy link"
          onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/join?code=${code.code}`)}
        >
          <Icon icon={Copy} size={18} />
        </Button>
      </div>
    </div>
  );
}
