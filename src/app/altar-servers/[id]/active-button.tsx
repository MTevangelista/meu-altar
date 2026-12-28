'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';
import { setAltarServerActive } from './actions';

// Desativar e reativar (RF-63), com confirmação.
export function ActiveButton({ altarServerId, active, name }: { altarServerId: string; active: boolean; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const warning = active
    ? `Desativar ${name}? Sai da lista de ativos e das próximas escalas. O cadastro e o histórico ficam guardados, e dá para reativar.`
    : `Reativar ${name}? Volta para a lista de servidores ativos.`;

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          if (!confirm(warning)) return;
          setError(null);
          startTransition(async () => {
            const result = await setAltarServerActive(altarServerId, !active);
            if (result.error) setError(result.error);
          });
        }}
        className={active ? `${secondaryButtonClassName} text-danger!` : primaryButtonClassName}
      >
        {active ? (isPending ? 'Desativando…' : 'Desativar servidor') : isPending ? 'Reativando…' : 'Reativar servidor'}
      </button>
    </div>
  );
}
