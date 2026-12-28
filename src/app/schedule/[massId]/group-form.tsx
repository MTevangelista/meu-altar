'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import { ErrorAlert, Field, inputClassName, secondaryButtonClassName } from '@/components/ui';
import type { Ministry } from '@/lib/labels';
import { setRosterGroup } from '../actions';

// Escala atribuída a um grupo, sem lista de nomes (RF-83).
export function GroupForm({
  massId,
  ministry,
  revision,
  group,
}: {
  massId: string;
  ministry: Ministry;
  revision: string | null;
  group: string | null;
}) {
  // O que foi digitado vale enquanto a escala não muda.
  const [draft, setDraft] = useState<{ revision: string | null; value: string } | null>(null);
  const value = draft && draft.revision === revision ? draft.value : (group ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useLayoutEffect(() => () => setError(null), []);

  function save(next: string) {
    setError(null);
    startTransition(async () => {
      const result = await setRosterGroup(massId, ministry, revision, next);
      if (result.error) setError(result.error);
      else setDraft(null);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(value);
      }}
      className="flex flex-col gap-2"
    >
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <Field label="Grupo responsável" hint="Para quando a missa fica com um grupo, sem lista de nomes. Ex.: Seminaristas.">
        <input
          value={value}
          onChange={(event) => setDraft({ revision, value: event.target.value })}
          maxLength={80}
          className={inputClassName}
        />
      </Field>
      <button type="submit" disabled={isPending || value.trim() === (group ?? '')} className={secondaryButtonClassName}>
        Salvar grupo
      </button>
      {group !== null && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => save('')}
          className="self-center py-1 text-[13px] font-semibold text-danger hover:underline disabled:opacity-60"
        >
          Retirar o grupo
        </button>
      )}
    </form>
  );
}
