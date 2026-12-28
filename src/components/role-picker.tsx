import type { ReactNode } from 'react';
import { ALTAR_SERVER_ROLE_LABELS, type AltarServerRole } from '@/lib/labels';

export function RolePicker({
  value,
  onChange,
  hint,
}: {
  value: AltarServerRole | null;
  onChange: (role: AltarServerRole) => void;
  hint?: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] font-semibold">Cargo</legend>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(ALTAR_SERVER_ROLE_LABELS) as AltarServerRole[]).map((role) => (
          <button
            key={role}
            type="button"
            aria-pressed={value === role}
            onClick={() => onChange(role)}
            className={`h-11 rounded-[10px] border text-sm font-semibold ${
              value === role ? 'border-accent bg-accent text-white' : 'border-field bg-white hover:bg-line-soft'
            }`}
          >
            {ALTAR_SERVER_ROLE_LABELS[role]}
          </button>
        ))}
      </div>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </fieldset>
  );
}
