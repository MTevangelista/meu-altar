'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';

// Par de botões aprovar/recusar que chama uma server action com o id do pedido.
export function DecisionButtons({
  approveLabel = 'Aceitar',
  rejectLabel = 'Recusar',
  rejectConfirm,
  decide,
}: {
  approveLabel?: string;
  rejectLabel?: string;
  rejectConfirm: string;
  decide: (approve: boolean) => Promise<{ error?: string }>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(approve: boolean) {
    if (!approve && !confirm(rejectConfirm)) return;
    setError(null);
    startTransition(async () => {
      const result = await decide(approve);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <div className="flex gap-2">
        <button type="button" disabled={isPending} onClick={() => run(true)} className={`${primaryButtonClassName} h-10 text-sm`}>
          {approveLabel}
        </button>
        <button type="button" disabled={isPending} onClick={() => run(false)} className={`${secondaryButtonClassName} h-10 text-sm`}>
          {rejectLabel}
        </button>
      </div>
    </div>
  );
}
