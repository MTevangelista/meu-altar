'use client';

import { useActionState } from 'react';
import { ErrorAlert, smallButtonClassName } from '@/components/ui';
import { cancelInvitation, renewInvitation, type InvitationLinkState } from './actions';
import { InvitationLink } from './invitation-link';

export type InvitationStatus = 'PENDING' | 'EXPIRED' | 'ACCEPTED' | 'CANCELED';

const STATUS_STYLES: Record<InvitationStatus, { label: string; className: string }> = {
  PENDING: { label: 'Pendente', className: 'bg-warning-soft text-warning' },
  ACCEPTED: { label: 'Aceito', className: 'bg-success-soft text-success' },
  EXPIRED: { label: 'Expirado', className: 'bg-line-soft text-muted' },
  CANCELED: { label: 'Cancelado', className: 'bg-line-soft text-muted' },
};

type Props = { id: string; title: string; details: string; status: InvitationStatus };

export function InvitationItem({ id, title, details, status }: Props) {
  const [renewState, renew, isRenewing] = useActionState<InvitationLinkState, FormData>(renewInvitation, {});
  const [cancelState, cancel, isCanceling] = useActionState<InvitationLinkState, FormData>(cancelInvitation, {});
  const style = STATUS_STYLES[status];
  const error = renewState.error ?? cancelState.error;

  return (
    <li className="flex flex-col gap-2 border-b border-line-soft py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <strong className="truncate text-sm">{title}</strong>
          <span className="text-xs text-muted">{details}</span>
        </div>
        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${style.className}`}>{style.label}</span>
      </div>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <InvitationLink key={renewState.link} state={renewState} />
      {(status === 'PENDING' || status === 'EXPIRED') && (
        <div className="flex gap-2">
          <form action={renew}>
            <input type="hidden" name="id" value={id} />
            <button type="submit" disabled={isRenewing || isCanceling} className={smallButtonClassName}>
              {isRenewing ? 'Enviando…' : status === 'PENDING' ? 'Reenviar' : 'Enviar de novo'}
            </button>
          </form>
          {status === 'PENDING' && (
            <form action={cancel}>
              <input type="hidden" name="id" value={id} />
              <button type="submit" disabled={isRenewing || isCanceling} className={`${smallButtonClassName} text-danger`}>
                {isCanceling ? 'Cancelando…' : 'Cancelar'}
              </button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
