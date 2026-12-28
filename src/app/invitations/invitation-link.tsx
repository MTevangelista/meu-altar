'use client';

import { useState } from 'react';
import { smallButtonClassName } from '@/components/ui';
import type { InvitationLinkState } from './actions';

// Resultado de criar/reenviar: avisa se o e-mail saiu e oferece o link para copiar ou mandar no WhatsApp.
export function InvitationLink({ state }: { state: InvitationLinkState }) {
  const [copied, setCopied] = useState(false);
  if (!state.link) return null;

  async function copy() {
    await navigator.clipboard.writeText(state.link!);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const whatsappText = `Você foi convidado para o Meu Altar. Abra o link para aceitar (vale por 7 dias): ${state.link}`;

  return (
    <div role="status" className="flex flex-col gap-2 rounded-[10px] bg-success-soft px-3 py-2.5 text-sm text-success">
      <p>
        {state.emailSent
          ? `Convite enviado para ${state.email}.`
          : `Convite criado para ${state.email}. Copie o link e mande para a pessoa.`}
      </p>
      <code className="break-all rounded-md bg-white/70 px-2 py-1 text-xs text-ink">{state.link}</code>
      <div className="flex gap-2">
        <button type="button" onClick={copy} className={smallButtonClassName}>
          {copied ? 'Copiado ✓' : 'Copiar link'}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
          target="_blank"
          rel="noreferrer"
          className={`${smallButtonClassName} inline-flex items-center`}
        >
          WhatsApp
        </a>
      </div>
    </div>
  );
}
