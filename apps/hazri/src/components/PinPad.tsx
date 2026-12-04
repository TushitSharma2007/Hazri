import { Icon, cx } from '@repo/ui';
import { Delete } from 'lucide-react';

/** Four dots and a big keypad. Calls onComplete on the 4th digit. */
export function PinPad({
  value,
  onChange,
  onComplete,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (pin: string) => void;
  disabled?: boolean;
}) {
  const press = (key: string) => {
    if (disabled) return;
    if (key === 'del') {
      onChange(value.slice(0, -1));
      return;
    }
    if (value.length >= 4) return;
    const next = value + key;
    onChange(next);
    if (next.length === 4) onComplete?.(next);
  };
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex gap-4" aria-label={`${value.length} of 4 digits`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={cx(
              'size-4 rounded-full border-2 border-ink',
              i < value.length ? 'bg-ink' : 'bg-transparent',
            )}
          />
        ))}
      </div>
      <div className="grid w-full max-w-xs grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((key) =>
          key === '' ? (
            <span key="blank" />
          ) : (
            <button
              key={key}
              type="button"
              disabled={disabled}
              aria-label={key === 'del' ? 'Delete' : key}
              onClick={() => {
                press(key);
              }}
              className="num flex h-16 items-center justify-center rounded-lg bg-surface text-2xl font-medium text-ink shadow-[0_1px_0_var(--line-strong)] active:bg-sunken disabled:opacity-40"
            >
              {key === 'del' ? <Icon icon={Delete} size={24} /> : key}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
