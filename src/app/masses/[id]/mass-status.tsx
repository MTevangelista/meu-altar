'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';
import { deleteMass, setMassCanceled, type MassActionResult } from '../actions';

// Cancelar e restaurar (RF-73) e excluir a avulsa sem escala (RN-12), sempre com confirmação.
export function MassStatus({
  massId,
  parishId,
  month,
  label,
  canceled,
  canDelete,
}: {
  massId: string;
  parishId: string;
  month: string;
  // "missa de 05/01/2027 às 19h"
  label: string;
  canceled: boolean;
  canDelete: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(question: string, action: () => Promise<MassActionResult>) {
    if (!confirm(question)) return;
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {canceled ? (
        <button
          type="button"
          disabled={isPending}
          onClick={() => run(`Restaurar a ${label}?`, () => setMassCanceled(massId, false))}
          className={primaryButtonClassName}
        >
          Restaurar missa
        </button>
      ) : (
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            run(`Cancelar a ${label}? Ela continua na lista, marcada como cancelada.`, () => setMassCanceled(massId, true))
          }
          className={`${secondaryButtonClassName} text-danger!`}
        >
          Cancelar missa
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => run(`Excluir a ${label}? Não dá para desfazer.`, () => deleteMass(massId, parishId, month))}
          className="self-center py-1 text-[13px] font-semibold text-danger hover:underline disabled:opacity-60"
        >
          Excluir missa
        </button>
      )}
    </div>
  );
}
