'use client';

import type { ReactNode } from 'react';
import { PhoneInput } from '@/components/phone-input';
import { inputClassName } from '@/components/ui';
import { RELATIONSHIPS } from '@/lib/labels';

type Values = { name: string; phone: string; relationship: string };

// Nome, telefone e parentesco de um responsável (ou contato de emergência).
export function GuardianFields({
  title,
  guardian,
  onChange,
  onRemove,
  note,
}: {
  title: string;
  guardian: Values;
  onChange: (changes: Partial<Values>) => void;
  onRemove?: () => void;
  note?: ReactNode;
}) {
  const options: string[] = [...RELATIONSHIPS];
  // Parentesco gravado com outro texto continua aparecendo.
  if (guardian.relationship && !options.includes(guardian.relationship)) options.push(guardian.relationship);

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-white p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-muted">{title}</span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-xs font-semibold text-danger hover:underline">
            Remover
          </button>
        )}
      </div>
      <input
        aria-label="Nome do responsável"
        placeholder="Nome"
        value={guardian.name}
        onChange={(event) => onChange({ name: event.target.value })}
        className={inputClassName}
      />
      <div className="grid grid-cols-2 gap-2.5">
        <PhoneInput aria-label="Telefone do responsável" value={guardian.phone} onValueChange={(phone) => onChange({ phone })} />
        <select
          aria-label="Parentesco"
          value={guardian.relationship}
          onChange={(event) => onChange({ relationship: event.target.value })}
          className={inputClassName}
        >
          <option value="">Parentesco</option>
          {options.map((relationship) => (
            <option key={relationship} value={relationship}>
              {relationship}
            </option>
          ))}
        </select>
      </div>
      {note && <p className="text-xs leading-relaxed text-muted">{note}</p>}
    </div>
  );
}
