'use client';

import { useState, useTransition } from 'react';
import {
  ErrorAlert,
  Field,
  inputClassName,
  primaryButtonClassName,
} from '@/components/ui';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { cleanAbbreviation, suggestAbbreviation, type ParishPayload } from '@/lib/parish';
import { createParish, updateParish } from './actions';
import { LocationFields, type LocationValue } from './location-fields';

type CommunityRow = { key: number; name: string; abbreviation: string; abbreviationEdited: boolean };

export type ParishFormInitial = {
  name: string;
  location: LocationValue;
  neighborhood: string;
  diocese: string;
  deanery: string;
};

const EMPTY: ParishFormInitial = {
  name: '',
  location: { state: '', city: '', cityCode: null },
  neighborhood: '',
  diocese: '',
  deanery: '',
};

type Props =
  | { mode: 'create'; initial?: undefined; parishId?: undefined }
  | { mode: 'edit'; parishId: string; initial: ParishFormInitial };

export function ParishForm(props: Props) {
  const initial = props.initial ?? EMPTY;
  const [name, setName] = useState(initial.name);
  const [location, setLocation] = useState(initial.location);
  const [neighborhood, setNeighborhood] = useState(initial.neighborhood);
  const [diocese, setDiocese] = useState(initial.diocese);
  const [deanery, setDeanery] = useState(initial.deanery);
  const [ministry, setMinistry] = useState<Ministry | ''>('');
  const [communities, setCommunities] = useState<CommunityRow[]>([
    { key: 0, name: '', abbreviation: '', abbreviationEdited: false },
  ]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);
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
    const payload: ParishPayload = {
      name,
      state: location.state,
      city: location.city,
      city_ibge_code: location.cityCode,
      neighborhood,
      diocese,
      deanery,
    };
    if (props.mode === 'create') {
      const rows = communities.filter((row, index) => index === 0 || row.name.trim() || row.abbreviation);
      if (!rows[0].name.trim()) return fail('Informe o nome da Matriz.');
      const invalid = rows.find((row) => !row.name.trim() || !/^[A-Z]{2,4}$/.test(row.abbreviation));
      if (invalid) return fail(`Confira a comunidade "${invalid.name || 'sem nome'}": nome e sigla de 2 a 4 letras.`);
      const [main, ...others] = rows.map(({ name: communityName, abbreviation }) => ({ name: communityName, abbreviation }));
      payload.ministry = ministry || null;
      payload.main_church = main;
      payload.communities = others;
    }
    return payload;
  }

  function submit() {
    setError(null);
    const payload = buildPayload();
    if (!payload) return;
    startTransition(async () => {
      const result = props.mode === 'edit' ? await updateParish(props.parishId, payload) : await createParish(payload);
      if (result?.error) showError(result.error);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      {error && <ErrorAlert>{error}</ErrorAlert>}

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
                      className="text-xs font-semibold text-muted hover:underline"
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
            className="h-10 rounded-[10px] border border-dashed border-field text-sm font-semibold text-accent hover:bg-accent-soft"
          >
            + Adicionar comunidade
          </button>
        </section>
      )}

      {props.mode === 'create' && (
        <Field label="Você coordena alguma pastoral? (opcional)">
          <select
            value={ministry}
            onChange={(event) => setMinistry(event.target.value as Ministry | '')}
            className={inputClassName}
          >
            <option value="">Não, só administro</option>
            {(Object.keys(MINISTRY_LABELS) as Ministry[]).map((value) => (
              <option key={value} value={value}>
                {MINISTRY_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      )}

      <details open={props.mode === 'edit'} className="rounded-xl border border-line bg-white p-3">
        <summary className="cursor-pointer text-[13px] font-semibold text-accent hover:underline">Bairro, diocese e forania (opcional)</summary>
        <div className="mt-3 flex flex-col gap-3">
          <Field label="Bairro">
            <input
              value={neighborhood}
              onChange={(event) => setNeighborhood(event.target.value)}
              placeholder="Bairro da matriz"
              className={inputClassName}
              maxLength={120}
            />
          </Field>
          <Field label="Diocese">
            <input
              value={diocese}
              onChange={(event) => setDiocese(event.target.value)}
              placeholder="Ex.: Arquidiocese de Campinas"
              className={inputClassName}
              maxLength={120}
            />
          </Field>
          <Field label="Forania">
            <input
              value={deanery}
              onChange={(event) => setDeanery(event.target.value)}
              className={inputClassName}
              maxLength={120}
            />
          </Field>
        </div>
      </details>

      <button type="submit" disabled={isPending} className={primaryButtonClassName}>
        {isPending ? 'Salvando…' : props.mode === 'create' ? 'Criar paróquia' : 'Salvar'}
      </button>
    </form>
  );
}
