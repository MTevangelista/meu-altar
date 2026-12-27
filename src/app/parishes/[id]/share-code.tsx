'use client';

import { useState } from 'react';
import { smallButtonClassName } from '@/components/ui';

// Código da paróquia com link para copiar ou mandar no WhatsApp (RF-41).
export function ShareCode({ code, link, parishName }: { code: string; link: string; parishName: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const text = `Código da ${parishName} no Meu Altar: ${code}. Coordenadores pedem entrada por este link: ${link}`;

  return (
    <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-4">
      <span className="text-xs font-semibold text-muted">Código da paróquia</span>
      <strong className="text-[26px] tracking-[0.08em]">{code}</strong>
      <span className="text-xs leading-relaxed text-muted">
        Coordenadores de outras pastorais usam o código para pedir entrada. Ele nunca muda.
      </span>
      <div className="flex gap-2">
        <button type="button" onClick={copy} className={smallButtonClassName}>
          {copied ? 'Copiado ✓' : 'Copiar link'}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noreferrer"
          className={`${smallButtonClassName} inline-flex items-center`}
        >
          WhatsApp
        </a>
      </div>
    </section>
  );
}
