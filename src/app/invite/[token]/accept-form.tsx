'use client';

import { useActionState, useState } from 'react';
import { PhoneInput } from '@/components/phone-input';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName } from '@/components/ui';
import { formatPhone } from '@/lib/format';
import { acceptInvitation, type AcceptState } from './actions';

type Props = {
  token: string;
  profile: { name: string; phone: string | null; birth_date: string | null };
};

// Convite de Admin, coordenação ou liderança: confirma os dados pessoais e aceita.
export function AcceptForm({ token, profile }: Props) {
  const [state, accept, isPending] = useActionState<AcceptState, FormData>(acceptInvitation, {});
  const [phone, setPhone] = useState(formatPhone(profile.phone ?? ''));

  return (
    <form action={accept} className="flex flex-col gap-3.5">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      <input type="hidden" name="token" value={token} />
      <Field label="Nome completo">
        <input name="name" autoComplete="name" required defaultValue={profile.name} className={inputClassName} />
      </Field>
      <Field label="Telefone">
        <PhoneInput name="phone" autoComplete="tel" required value={phone} onValueChange={setPhone} />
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
