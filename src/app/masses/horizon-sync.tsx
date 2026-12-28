'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { ErrorAlert, secondaryButtonClassName } from '@/components/ui';
import { extendRecurrences } from './actions';

// Aparece no lugar do mês enquanto faltam datas das missas recorrentes. Pede ao servidor para completá-las;
// quando termina, a página volta já com as missas, para nenhum mês aparecer pela metade.
export function HorizonSync({ parishId }: { parishId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const sync = useCallback(() => {
    startTransition(async () => {
      const result = await extendRecurrences(parishId);
      setError(result.error ?? null);
    });
  }, [parishId]);

  useEffect(() => {
    sync();
  }, [sync]);

  if (!error) {
    return (
      <p role="status" className="text-sm text-muted">
        Preparando as missas recorrentes…
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <ErrorAlert>{error}</ErrorAlert>
      <button type="button" disabled={isPending} onClick={sync} className={secondaryButtonClassName}>
        Tentar de novo
      </button>
    </div>
  );
}
