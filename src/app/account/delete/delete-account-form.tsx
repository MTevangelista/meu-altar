'use client';

import { useLayoutEffect, useState, useTransition, type FormEvent } from 'react';
import { ErrorAlert } from '@/components/ui';
import { deleteOwnAccount } from './actions';

export function DeleteAccountForm({ parishIdsToDelete }: { parishIdsToDelete: string[] }) {
  const [understood, setUnderstood] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, startSubmit] = useTransition();

  // A tela fica guardada ao navegar: a confirmação não pode voltar já marcada.
  useLayoutEffect(
    () => () => {
      setUnderstood(false);
      setError(null);
    },
    [],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startSubmit(async () => {
      const result = await deleteOwnAccount(parishIdsToDelete);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white p-3 text-sm leading-relaxed">
        <input
          type="checkbox"
          checked={understood}
          onChange={(event) => setUnderstood(event.target.checked)}
          className="mt-1 size-4 accent-accent"
        />
        <span>
          {parishIdsToDelete.length > 0
            ? 'Entendo que a conta e a paróquia serão apagadas e que não dá para desfazer.'
            : 'Entendo que a conta será apagada e que não dá para desfazer.'}
        </span>
      </label>
      <button
        type="submit"
        disabled={!understood || isSubmitting}
        className="flex h-12 w-full items-center justify-center rounded-xl bg-danger text-[15px] font-bold text-white hover:opacity-90 disabled:opacity-60 disabled:hover:opacity-60"
      >
        {isSubmitting ? 'Apagando…' : 'Apagar minha conta'}
      </button>
    </form>
  );
}
