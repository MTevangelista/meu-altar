'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import {
  ErrorAlert,
  Field,
  inputClassName,
  primaryButtonClassName,
  secondaryButtonClassName,
  smallButtonClassName,
} from '@/components/ui';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import {
  cleanAbbreviation,
  joinPath,
  suggestAbbreviation,
  type ParishPayload,
  type SimilarParish,
} from '@/lib/parish';
import { createParish, updateParish } from './actions';
import { DioceseField, type DioceseValue } from './diocese-field';
import { LocationFields, type LocationValue } from './location-fields';

type CommunityRow = { key: number; name: string; abbreviation: string; abbreviationEdited: boolean };

export type ParishFormInitial = {
  name: string;
  location: LocationValue;
  neighborhood: string;
  diocese: DioceseValue;
  deanery: string;
};

const EMPTY: ParishFormInitial = {
  name: '',
  location: { state: '', city: '', cityCode: null },
  neighborhood: '',
  diocese: { id: null, name: '', manual: false },
  deanery: '',
};

type Props =
  | { mode: 'create'; ministry: Ministry | null; initial?: undefined; parishId?: undefined }
  | { mode: 'edit'; parishId: string; initial: ParishFormInitial; ministry?: undefined };

export function ParishForm(props: Props) {
  const initial = props.initial ?? EMPTY;
  const [name, setName] = useState(initial.name);
  const [location, setLocation] = useState(initial.location);
  const [neighborhood, setNeighborhood] = useState(initial.neighborhood);
  const [diocese, setDiocese] = useState(initial.diocese);
  const [deanery, setDeanery] = useState(initial.deanery);
  const [communities, setCommunities] = useState<CommunityRow[]>([
    { key: 0, name: '', abbreviation: '', abbreviationEdited: false },
  ]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [similar, setSimilar] = useState<SimilarParish[] | null>(null);
  const [isPending, startTransition] = useTransition();

  function updateCommunity(key: number, change: Partial<CommunityRow>) {
    setCommunities((rows) =>
      rows.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...change };
        if (change.name !== undefined && !next.abbreviationEdited) next.abbreviation = suggestAbbreviation(change.name);
        return next;
      }),
    );
  }

  function showError(message: string) {
    setError(message);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function fail(message: string): null {
    showError(message);
    return null;
  }

  function buildPayload(): ParishPayload | null {
    if (!name.trim()) return fail('Informe o nome da paróquia.');
    if (!location.state || !location.city.trim()) return fail('Escolha o estado e a cidade.');
    if (!diocese.id && !(diocese.manual && diocese.name.trim())) return fail('Escolha a diocese na lista ou digite manualmente.');
    const payload: ParishPayload = {
      name,
      state: location.state,
      city: location.city,
      city_ibge_code: location.cityCode,
      neighborhood,
      diocese_id: diocese.id,
      diocese_name: diocese.id ? '' : diocese.name,
      deanery,
    };
    if (props.mode === 'create') {
      const rows = communities.filter((row, index) => index === 0 || row.name.trim() || row.abbreviation);
      if (!rows[0].name.trim()) return fail('Informe o nome da Matriz.');
      const invalid = rows.find((row) => !row.name.trim() || !/^[A-Z]{2,4}$/.test(row.abbreviation));
      if (invalid) return fail(`Confira a comunidade "${invalid.name || 'sem nome'}": nome e sigla de 2 a 4 letras.`);
      const [main, ...others] = rows.map(({ name: communityName, abbreviation }) => ({ name: communityName, abbreviation }));
      payload.ministry = props.ministry;
      payload.main_church = main;
      payload.communities = others;
    }
    return payload;
  }

  function submit(confirmed: boolean) {
    setError(null);
    const payload = buildPayload();
    if (!payload) return;
    startTransition(async () => {
      if (props.mode === 'edit') {
        const result = await updateParish(props.parishId, payload);
        if (result?.error) showError(result.error);
        return;
      }
      const result = await createParish(payload, confirmed);
      if (result?.error) showError(result.error);
      else if (result?.similar) {
        setSimilar(result.similar);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  if (similar) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-[17px] font-bold">Essa paróquia já está no Meu Altar?</h2>
        <p className="text-sm leading-relaxed text-muted">
          Encontramos paróquias parecidas em {location.city}/{location.state}. Se for uma delas, peça entrada em vez de
          cadastrar de novo.
        </p>
        <ul className="rounded-xl border border-line bg-white px-3.5">
          {similar.map((parish) => (
            <li key={parish.id} className="flex items-center justify-between gap-3 border-b border-line-soft py-3 last:border-b-0">
              <span className="flex min-w-0 flex-col gap-0.5">
                <strong className="text-sm">{parish.name}</strong>
                <span className="text-xs text-muted">
                  {[parish.neighborhood, `${parish.city}/${parish.state}`, parish.code].filter(Boolean).join(' · ')}
                </span>
              </span>
              {props.ministry && (
                <Link href={joinPath(parish.code)} className={`${smallButtonClassName} inline-flex shrink-0 items-center`}>
                  É esta
                </Link>
              )}
            </li>
          ))}
        </ul>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <button type="button" disabled={isPending} onClick={() => submit(true)} className={primaryButtonClassName}>
          {isPending ? 'Cadastrando…' : 'Não é nenhuma — cadastrar'}
        </button>
        <button type="button" disabled={isPending} onClick={() => setSimilar(null)} className={secondaryButtonClassName}>
          Voltar e corrigir os dados
        </button>
      </section>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(false);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      {error && <ErrorAlert>{error}</ErrorAlert>}

      {props.mode === 'create' && props.ministry && (
        <p className="rounded-[10px] bg-accent-soft px-3 py-2.5 text-sm text-accent">
          Você fica como coordenador(a) principal de <strong>{MINISTRY_LABELS[props.ministry]}</strong> nesta paróquia.
        </p>
      )}

      <Field label="Nome da paróquia">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Ex.: Paróquia Nossa Senhora de Fátima"
          className={inputClassName}
          maxLength={120}
        />
      </Field>

      <LocationFields value={location} onChange={setLocation} />

      <Field label="Bairro">
        <input
          value={neighborhood}
          onChange={(event) => setNeighborhood(event.target.value)}
          placeholder="Bairro da matriz"
          className={inputClassName}
        />
      </Field>

      <DioceseField value={diocese} onChange={setDiocese} />

      <Field label="Forania (opcional)">
        <input value={deanery} onChange={(event) => setDeanery(event.target.value)} className={inputClassName} />
      </Field>

      {props.mode === 'create' && (
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[13px] font-semibold">Comunidades</h2>
            <span className="text-xs text-muted">a sigla aparece na escala</span>
          </div>
          <ul className="flex flex-col gap-2">
            {communities.map((row, index) => (
              <li key={row.key} className="flex flex-col gap-2 rounded-xl border border-line bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-accent">{index === 0 ? 'Matriz' : `Comunidade ${index}`}</span>
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={() => setCommunities((rows) => rows.filter((item) => item.key !== row.key))}
                      className="text-xs font-semibold text-muted"
                    >
                      Remover
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_76px] gap-2">
                  <input
                    aria-label={index === 0 ? 'Nome da Matriz' : `Nome da comunidade ${index}`}
                    value={row.name}
                    onChange={(event) => updateCommunity(row.key, { name: event.target.value })}
                    placeholder={index === 0 ? 'Ex.: N. Sra. de Fátima' : 'Ex.: São José Operário'}
                    className={inputClassName}
                    maxLength={80}
                  />
                  <input
                    aria-label="Sigla"
                    value={row.abbreviation}
                    onChange={(event) =>
                      updateCommunity(row.key, {
                        abbreviation: cleanAbbreviation(event.target.value),
                        abbreviationEdited: true,
                      })
                    }
                    placeholder="SIGLA"
                    className={`${inputClassName} text-center font-bold uppercase`}
                  />
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setCommunities((rows) => [...rows, { key: nextKey, name: '', abbreviation: '', abbreviationEdited: false }]);
              setNextKey((key) => key + 1);
            }}
            className="h-10 rounded-[10px] border border-dashed border-field text-sm font-semibold text-accent"
          >
            + Adicionar comunidade
          </button>
        </section>
      )}

      <div className="flex flex-col gap-2">
        {props.mode === 'create' && (
          <span className="text-center text-xs leading-relaxed text-muted">
            Antes de salvar, verificamos se a paróquia já existe. Depois geramos o código para compartilhar (ex.: PAR-7K3QX9).
          </span>
        )}
        <button type="submit" disabled={isPending} className={primaryButtonClassName}>
          {isPending ? 'Salvando…' : props.mode === 'create' ? 'Cadastrar paróquia' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
