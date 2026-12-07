'use client';

import { useActionState } from 'react';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName } from '@/components/ui';
import { acceptInvitation, type AcceptState } from './actions';

type Props = {
  token: string;
  profile: { name: string; phone: string | null; birth_date: string | null };
};

// Convite de Admin, coordenação ou liderança: confirma os dados pessoais e aceita.
export function AcceptForm({ token, profile }: Props) {
  const [state, accept, isPending] = useActionState<AcceptState, FormData>(acceptInvitation, {});

  return (
    <form action={accept} className="flex flex-col gap-3.5">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      <input type="hidden" name="token" value={token} />
      <Field label="Nome completo">
        <input name="name" autoComplete="name" required defaultValue={profile.name} className={inputClassName} />
      </Field>
      <Field label="Telefone">
        <input name="phone" type="tel" autoComplete="tel" required defaultValue={profile.phone ?? ''} placeholder="(00) 00000-0000" className={inputClassName} />
      </Field>
      <Field label="Data de nascimento">
        <input name="birth_date" type="date" required defaultValue={profile.birth_date ?? ''} className={inputClassName} />
      </Field>
      <button type="submit" disabled={isPending} className={`mt-1 ${primaryButtonClassName}`}>
        {isPending ? 'Aceitando…' : 'Aceitar convite'}
      </button>
    </form>
  );
}
