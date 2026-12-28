'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, Field, inputClassName, secondaryButtonClassName } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { endRecurrence } from '../../actions';

// Encerrar, com confirmação. O que já passou e o que foi mexido à mão ficam.
export function EndRecurrence({
  recurrenceId,
  today,
  yesterday,
  endsOn,
}: {
  recurrenceId: string;
  today: string;
  yesterday: string;
  endsOn: string | null;
}) {
  const [lastDate, setLastDate] = useState(endsOn && endsOn < today ? endsOn : today);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-line bg-white p-4">
      <Field
        label="Última data"
        hint="Depois dela não há mais missas. Datas alteradas, canceladas ou com escala continuam, e o passado não muda."
      >
        <input
          type="date"
          min={yesterday}
          max={endsOn ?? undefined}
          value={lastDate}
          onChange={(event) => setLastDate(event.target.value)}
          className={inputClassName}
        />
      </Field>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <button
        type="button"
        disabled={isPending || !lastDate}
        onClick={() => {
          if (!confirm(`Encerrar esta missa recorrente? A última data será ${formatDate(lastDate)}.`)) return;
          setError(null);
          startTransition(async () => {
            const result = await endRecurrence(recurrenceId, lastDate);
            if (result.error) setError(result.error);
          });
        }}
        className={`${secondaryButtonClassName} text-danger!`}
      >
        {isPending ? 'Encerrando…' : 'Encerrar'}
      </button>
    </div>
  );
}
