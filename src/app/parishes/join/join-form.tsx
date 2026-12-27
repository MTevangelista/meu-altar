'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import type { ParishSummary } from '@/lib/parish';
import { findParishByCode, requestToJoin } from '../actions';

// Busca a paróquia pelo código, mostra para conferir e envia o pedido (RF-22).
export function JoinForm({ ministries, initialCode }: { ministries: Ministry[]; initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [ministry, setMinistry] = useState<Ministry>(ministries[0]);
  const [parish, setParish] = useState<ParishSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function search() {
    setError(null);
    if (code.trim().length < 6) {
      setError('Digite o código completo (ex.: PAR-7K3QX9).');
      return;
    }
    startTransition(async () => {
      const found = await findParishByCode(code);
      if (!found) setError('Não encontramos paróquia com esse código. Confira com quem compartilhou.');
      setParish(found);
    });
  }

  function send() {
    if (!parish) return;
    setError(null);
    startTransition(async () => {
      const result = await requestToJoin(parish.code, ministry);
      if (result?.error) setError(result.error);
    });
  }

  if (parish) {
    const alreadyCoordinated = parish.coordinated_ministries.includes(ministry);
    return (
      <section className="flex flex-col gap-4">
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <div className="flex flex-col gap-1 rounded-[14px] border border-line bg-white p-4">
          <span className="text-xs font-bold tracking-[0.05em] text-accent">{parish.code}</span>
          <strong className="text-[17px]">{parish.name}</strong>
          <span className="text-sm text-muted">
            {[parish.neighborhood, `${parish.city}/${parish.state}`].filter(Boolean).join(' · ')}
          </span>
          <span className="text-sm text-muted">
            {[parish.diocese_name, `${parish.community_count} ${parish.community_count === 1 ? 'comunidade' : 'comunidades'}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>

        {ministries.length > 1 ? (
          <Field label="Entrar como coordenador(a) de">
            <select value={ministry} onChange={(event) => setMinistry(event.target.value as Ministry)} className={inputClassName}>
              {ministries.map((item) => (
                <option key={item} value={item}>
                  {MINISTRY_LABELS[item]}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="text-sm">
            Você vai pedir para entrar como coordenador(a) de <strong>{MINISTRY_LABELS[ministry]}</strong>.
          </p>
        )}

        <p className="text-xs leading-relaxed text-muted">
          {alreadyCoordinated
            ? 'Essa pastoral já tem coordenação nesta paróquia.'
            : 'Essa pastoral ainda não tem coordenação nesta paróquia.'}{' '}
          Qualquer coordenador da paróquia pode aprovar o pedido.
        </p>

        <button type="button" onClick={send} disabled={isPending} className={primaryButtonClassName}>
          {isPending ? 'Enviando…' : 'Pedir entrada'}
        </button>
        <button type="button" onClick={() => setParish(null)} disabled={isPending} className={secondaryButtonClassName}>
          Não é esta
        </button>
      </section>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        search();
      }}
      className="flex flex-col gap-4"
    >
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <Field label="Código da paróquia">
        <input
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          placeholder="PAR-7K3QX9"
          autoCapitalize="characters"
          autoComplete="off"
          className={`${inputClassName} font-semibold tracking-[0.08em]`}
          maxLength={12}
        />
      </Field>
      <button type="submit" disabled={isPending} className={primaryButtonClassName}>
        {isPending ? 'Buscando…' : 'Buscar paróquia'}
      </button>
    </form>
  );
}
