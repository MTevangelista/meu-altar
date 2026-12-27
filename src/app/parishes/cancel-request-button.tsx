'use client';

import { useState, useTransition } from 'react';
import { smallButtonClassName } from '@/components/ui';

// Botão "Cancelar pedido" para pedidos de entrada e de nova paróquia.
export function CancelRequestButton({ cancel, confirmText }: { cancel: () => Promise<{ error?: string }>; confirmText: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          if (!confirm(confirmText)) return;
          setError(null);
          startTransition(async () => {
            const result = await cancel();
            if (result.error) setError(result.error);
          });
        }}
        className={`${smallButtonClassName} self-start`}
      >
        {isPending ? 'Cancelando…' : 'Cancelar pedido'}
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
