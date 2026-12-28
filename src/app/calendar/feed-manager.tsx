'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import {
  ErrorAlert,
  primaryButtonClassName,
  secondaryButtonClassName,
  smallButtonClassName,
} from '@/components/ui';
import { createCalendarLink, removeCalendarLink, type CalendarLinkResult } from './actions';

// Gerar, copiar, trocar e desligar o link de assinatura. O endereço só aparece logo depois de gerado: o banco
// não guarda o token.
export function FeedManager({ activeSince }: { activeSince: string | null }) {
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  // A navegação guarda o estado da tela: o link não pode continuar visível na volta.
  useLayoutEffect(
    () => () => {
      setLink(null);
      setError(null);
      setCopied(false);
    },
    [],
  );

  function run(action: () => Promise<CalendarLinkResult>, confirmation?: string) {
    if (confirmation && !confirm(confirmation)) return;
    setError(null);
    setCopied(false);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else setLink(result.link ?? null);
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link!);
      setCopied(true);
    } catch {
      setError('Não foi possível copiar. Toque no link, selecione tudo e copie.');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error && <ErrorAlert>{error}</ErrorAlert>}

      {link ? (
        <div role="status" className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-4">
          <p className="text-sm font-semibold">Seu link está pronto. Copie agora: ele não aparece de novo.</p>
          <code className="select-all break-all rounded-md bg-line-soft px-2 py-1.5 text-xs">{link}</code>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={smallButtonClassName}>
              {copied ? 'Copiado ✓' : 'Copiar link'}
            </button>
            {/* "webcal" abre o aplicativo de calendário do aparelho já na assinatura. */}
            <a href={link.replace(/^https?:/, 'webcal:')} className={`${smallButtonClassName} inline-flex items-center`}>
              Abrir no calendário do celular
            </a>
          </div>
        </div>
      ) : activeSince ? (
        <p className="rounded-[10px] bg-success-soft px-3 py-2.5 text-sm leading-relaxed text-success">
          Há um link ativo, gerado em {activeSince}. Para copiar de novo, troque o link: o anterior para de funcionar.
        </p>
      ) : null}

      {activeSince || link ? (
        <>
          <button
            type="button"
            disabled={isPending}
            onClick={() =>
              run(createCalendarLink, 'Trocar o link? Os calendários que usam o link atual param de atualizar.')
            }
            className={secondaryButtonClassName}
          >
            {isPending ? 'Aguarde…' : 'Trocar o link'}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => run(removeCalendarLink, 'Desligar o link? Os calendários que o usam param de atualizar.')}
            className="self-center text-[13px] font-semibold text-danger hover:underline disabled:opacity-60"
          >
            Desligar o link
          </button>
        </>
      ) : (
        <button type="button" disabled={isPending} onClick={() => run(createCalendarLink)} className={primaryButtonClassName}>
          {isPending ? 'Gerando…' : 'Gerar link'}
        </button>
      )}
    </div>
  );
}
