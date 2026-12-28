'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert } from '@/components/ui';
import { endMembership } from '../actions';

type Props = {
  membershipId: string;
  label: string;
  warning: string;
  // true = a própria pessoa sai (RF-26, RF-51); false = remove outra pessoa da equipe (RF-23, RF-24)
  leaving: boolean;
  // true = a última pessoa sai e a paróquia é apagada (RF-27a)
  deletesParish?: boolean;
};

export function EndMembershipButton({ membershipId, label, warning, leaving, deletesParish = false }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className={`flex flex-col gap-2 ${leaving ? '' : 'items-end'}`}>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <button
        type="button"
        disabled={isPending}
        onClick={() => {
          if (!confirm(warning)) return;
          setError(null);
          startTransition(async () => {
            const result = await endMembership(membershipId, leaving, deletesParish);
            if (result?.error) setError(result.error);
          });
        }}
        className={`font-semibold text-danger hover:underline disabled:opacity-60 ${leaving ? 'py-1 text-[13px]' : 'px-1.5 text-xs'}`}
      >
        {isPending ? (leaving ? 'Saindo…' : 'Removendo…') : label}
      </button>
    </div>
  );
}
