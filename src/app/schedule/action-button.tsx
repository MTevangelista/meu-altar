'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import { ErrorAlert } from '@/components/ui';
import type { RosterActionResult } from './actions';

// Botão de uma ação da escala (marcar como pronta, reabrir, publicar), com confirmação quando há o que avisar.
// "action" é uma Server Action já com os argumentos (bind).
export function ActionButton({
  action,
  confirmation,
  className,
  children,
}: {
  action: () => Promise<RosterActionResult>;
  confirmation?: string;
  className: string;
  children: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // A navegação guarda o estado da tela: um erro antigo não reaparece na volta.
  useLayoutEffect(() => () => setError(null), []);

  function run() {
    if (confirmation && !confirm(confirmation)) return;
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <button type="button" onClick={run} disabled={isPending} className={className}>
        {children}
      </button>
    </div>
  );
}
