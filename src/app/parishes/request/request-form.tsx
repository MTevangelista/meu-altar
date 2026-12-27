'use client';

import { useActionState, useState } from 'react';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName } from '@/components/ui';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { requestNewParish, type ActionResult } from '../actions';
import { LocationFields, type LocationValue } from '../location-fields';

export function RequestForm({ ministries }: { ministries: Ministry[] }) {
  const [state, send, isPending] = useActionState<ActionResult, FormData>(requestNewParish, {});
  // Controlados: o React limpa campos não controlados depois da action, mesmo quando ela devolve erro.
  const [location, setLocation] = useState<LocationValue>({ state: '', city: '', cityCode: null });
  const [parishName, setParishName] = useState('');
  const [message, setMessage] = useState('');

  return (
    <form action={send} className="flex flex-col gap-4">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}

      {ministries.length > 1 ? (
        <Field label="Pastoral">
          <select name="ministry" defaultValue={ministries[0]} className={inputClassName}>
            {ministries.map((item) => (
              <option key={item} value={item}>
                {MINISTRY_LABELS[item]}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <input type="hidden" name="ministry" value={ministries[0]} />
      )}

      <Field label="Nome da paróquia">
        <input
          name="parish_name"
          value={parishName}
          onChange={(event) => setParishName(event.target.value)}
          required
          maxLength={120}
          className={inputClassName}
        />
      </Field>

      <LocationFields value={location} onChange={setLocation} />
      <input type="hidden" name="state" value={location.state} />
      <input type="hidden" name="city" value={location.city} />

      <Field label="Mensagem para o Master (opcional)" hint="Conte, por exemplo, quem indicou você para coordenar lá.">
        <textarea
          name="message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={3}
          maxLength={500}
          className={`${inputClassName} h-auto py-2.5`}
        />
      </Field>

      <button type="submit" disabled={isPending} className={primaryButtonClassName}>
        {isPending ? 'Enviando…' : 'Enviar pedido'}
      </button>
    </form>
  );
}
