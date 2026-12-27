'use client';

import { useActionState } from 'react';
import { ErrorAlert, primaryButtonClassName } from '@/components/ui';
import { openReceivedInvitation, type OpenInvitationState } from './actions';

type Props = { id: string; inviterName: string; description: string; expires: string };

// Convite recebido, na tela inicial e em "Fui convidado".
export function ReceivedInvitation({ id, inviterName, description, expires }: Props) {
  const [state, open, isPending] = useActionState<OpenInvitationState, FormData>(openReceivedInvitation, {});

  return (
    <section className="flex flex-col gap-2 rounded-[14px] bg-accent-soft p-4">
      <span className="text-[11px] font-bold tracking-[0.08em] text-accent">VOCÊ FOI CONVIDADO</span>
      <p className="text-[15px] leading-relaxed">
        <strong>{inviterName}</strong> convidou você para {description}.
      </p>
      <span className="text-xs text-muted">Convite válido até {expires}</span>
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      <form action={open}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" disabled={isPending} className={`mt-1 ${primaryButtonClassName}`}>
          {isPending ? 'Abrindo…' : 'Ver convite'}
        </button>
      </form>
    </section>
  );
}
