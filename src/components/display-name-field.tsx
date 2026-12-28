'use client';

import { useEffect, useState } from 'react';
import { Field, inputClassName } from '@/components/ui';
import { hasFirstAndLastName } from '@/lib/altar-server-registration';

// Confere o nome na escala enquanto digita (RF-68), com uma pequena espera.
// "check" precisa ser estável (useCallback), senão a consulta recomeça a cada tecla.
export function useDisplayNameConflict(displayName: string, check: (name: string) => Promise<string | null>): string | null {
  const [result, setResult] = useState<{ name: string; conflict: string | null }>({ name: '', conflict: null });

  useEffect(() => {
    if (!hasFirstAndLastName(displayName)) return;
    let canceled = false;
    const timer = setTimeout(async () => {
      const conflict = await check(displayName);
      if (!canceled) setResult({ name: displayName, conflict });
    }, 350);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [displayName, check]);

  // Só vale a resposta da checagem do nome que está digitado agora.
  return hasFirstAndLastName(displayName) && result.name === displayName ? result.conflict : null;
}

export function DisplayNameField({
  value,
  onChange,
  suggestion,
  conflict,
}: {
  value: string;
  onChange: (value: string) => void;
  suggestion: string;
  conflict: string | null;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Field label="Nome na escala · nome e sobrenome">
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={suggestion || 'Ex.: Lucas Silva'}
          autoComplete="off"
          aria-invalid={Boolean(conflict)}
          className={inputClassName}
        />
      </Field>
      {conflict ? (
        <p className="rounded-[10px] bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
          Já existe <strong>{conflict}</strong> na paróquia, e os dois ficariam iguais na escala. Use outro sobrenome.
        </p>
      ) : (
        <p className="text-xs leading-relaxed text-muted">É assim que o nome aparece na escala impressa.</p>
      )}
      {suggestion && hasFirstAndLastName(suggestion) && suggestion !== value.trim() && (
        <button
          type="button"
          onClick={() => onChange(suggestion)}
          className="self-start rounded-full border border-field bg-white px-3 py-1 text-xs font-semibold hover:bg-line-soft"
        >
          Usar “{suggestion}”
        </button>
      )}
    </div>
  );
}
