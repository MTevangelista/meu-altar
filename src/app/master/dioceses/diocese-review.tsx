'use client';

import { useState, useTransition } from 'react';
import { cardClassName, ErrorAlert, Field, inputClassName, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';
import { BRAZILIAN_STATES } from '@/lib/labels';
import { mergeDiocese, reviewDiocese } from '../actions';

export type DioceseRow = { id: string; name: string; state: string | null };

export function DioceseReview({ diocese, details, reviewed }: { diocese: DioceseRow; details: string; reviewed: DioceseRow[] }) {
  const [name, setName] = useState(diocese.name);
  const [state, setState] = useState(diocese.state ?? '');
  const [mergeInto, setMergeInto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
    });
  }

  return (
    <article className={`${cardClassName} flex flex-col gap-3`}>
      {details && <span className="text-xs text-muted">{details}</span>}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-2">
        <Field label="Nome">
          <input value={name} onChange={(event) => setName(event.target.value)} className={inputClassName} />
        </Field>
        <Field label="UF">
          <select value={state} onChange={(event) => setState(event.target.value)} className={`${inputClassName} px-2`}>
            <option value="">—</option>
            {BRAZILIAN_STATES.map(([code]) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <button
        type="button"
        disabled={isPending}
        onClick={() => run(() => reviewDiocese(diocese.id, name, state))}
        className={`${primaryButtonClassName} h-10 text-sm`}
      >
        Confirmar diocese
      </button>
      {reviewed.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line-soft pt-3">
          <Field label="Ou é a mesma que">
            <select value={mergeInto} onChange={(event) => setMergeInto(event.target.value)} className={inputClassName}>
              <option value="">Escolha da lista</option>
              {reviewed.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.state ? ` (${item.state})` : ''}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            disabled={isPending || !mergeInto}
            onClick={() => run(() => mergeDiocese(diocese.id, mergeInto))}
            className={`${secondaryButtonClassName} h-10 text-sm`}
          >
            Juntar com a escolhida
          </button>
        </div>
      )}
    </article>
  );
}
