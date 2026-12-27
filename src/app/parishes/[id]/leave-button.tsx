'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, secondaryButtonClassName } from '@/components/ui';
import { leaveMembership } from '../actions';

// Sair da paróquia (RF-26) ou da comunidade (RF-51), com confirmação.
export function LeaveButton({ membershipId, label, warning }: { membershipId: string; label: string; warning: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          if (!confirm(warning)) return;
          startTransition(async () => {
            const result = await leaveMembership(membershipId);
            if (result?.error) setError(result.error);
          });
        }}
        className={`${secondaryButtonClassName} text-danger`}
      >
        {isPending ? 'Saindo…' : label}
      </button>
    </div>
  );
}
