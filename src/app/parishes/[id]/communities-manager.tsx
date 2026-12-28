'use client';

import { useState, useTransition } from 'react';
import { ErrorAlert, inputClassName, primaryButtonClassName, smallButtonClassName } from '@/components/ui';
import { cleanAbbreviation, suggestAbbreviation } from '@/lib/parish';
import { saveCommunity, setCommunityActive } from '../actions';

export type CommunityRow = {
  id: string;
  name: string;
  abbreviation: string;
  address: string | null;
  is_main_church: boolean;
  active: boolean;
};

type Draft = { id: string | null; name: string; abbreviation: string; address: string; abbreviationEdited: boolean };

// Lista de comunidades; a coordenação adiciona, edita e desativa (RF-27, RF-45).
export function CommunitiesManager({
  parishId,
  communities,
  canEdit,
}: {
  parishId: string;
  communities: CommunityRow[];
  canEdit: boolean;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ error?: string }>, onSuccess?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else onSuccess?.();
    });
  }

  function edit(community: CommunityRow) {
    setError(null);
    setDraft({
      id: community.id,
      name: community.name,
      abbreviation: community.abbreviation,
      address: community.address ?? '',
      abbreviationEdited: true,
    });
  }

  const form = draft && (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveCommunity(parishId, draft.id, draft.name, draft.abbreviation, draft.address), () => setDraft(null));
      }}
      className="flex flex-col gap-2 py-3"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_76px] gap-2">
        <input
          aria-label="Nome da comunidade"
          value={draft.name}
          onChange={(event) =>
            setDraft({
              ...draft,
              name: event.target.value,
              abbreviation: draft.abbreviationEdited ? draft.abbreviation : suggestAbbreviation(event.target.value),
            })
          }
          placeholder="Nome da comunidade"
          className={inputClassName}
          maxLength={80}
          autoFocus
        />
        <input
          aria-label="Sigla"
          value={draft.abbreviation}
          onChange={(event) => setDraft({ ...draft, abbreviation: cleanAbbreviation(event.target.value), abbreviationEdited: true })}
          placeholder="SIGLA"
          className={`${inputClassName} text-center font-bold`}
        />
      </div>
      <input
        aria-label="Endereço"
        value={draft.address}
        onChange={(event) => setDraft({ ...draft, address: event.target.value })}
        placeholder="Endereço (opcional)"
        className={inputClassName}
      />
      <div className="flex gap-2">
        <button type="submit" disabled={isPending} className={`${primaryButtonClassName} h-10 text-sm`}>
          {isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" onClick={() => setDraft(null)} className={`${smallButtonClassName} h-10 px-4`}>
          Cancelar
        </button>
      </div>
    </form>
  );

  const active = communities.filter((community) => community.active);
  const inactive = communities.filter((community) => !community.active);

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <ul className="rounded-xl border border-line bg-white px-3.5">
        {active.map((community) =>
          draft?.id === community.id ? (
            <li key={community.id} className="border-b border-line-soft last:border-b-0">
              {form}
            </li>
          ) : (
            <li key={community.id} className="flex items-center gap-2.5 border-b border-line-soft py-2.5 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <strong className="text-sm">{community.name}</strong>
                {(community.is_main_church || community.address) && (
                  <span className="text-xs text-muted">
                    {community.is_main_church && <span className="font-semibold text-accent">Matriz</span>}
                    {community.is_main_church && community.address && ' · '}
                    {community.address}
                  </span>
                )}
              </span>
              <span className="rounded-md bg-accent-soft px-2 py-1 text-[13px] font-bold text-accent">{community.abbreviation}</span>
              {canEdit && !draft && (
                <span className="flex gap-1">
                  <button type="button" onClick={() => edit(community)} className="px-1.5 text-xs font-semibold text-accent hover:underline">
                    Editar
                  </button>
                  {!community.is_main_church && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        if (confirm(`Desativar ${community.name}? Ela some das novas escalas, mas o histórico fica.`)) {
                          run(() => setCommunityActive(community.id, false));
                        }
                      }}
                      className="px-1.5 text-xs font-semibold text-muted hover:underline"
                    >
                      Desativar
                    </button>
                  )}
                </span>
              )}
            </li>
          ),
        )}
        {draft && draft.id === null && <li>{form}</li>}
      </ul>

      {canEdit && !draft && (
        <button
          type="button"
          onClick={() => setDraft({ id: null, name: '', abbreviation: '', address: '', abbreviationEdited: false })}
          className="h-10 rounded-[10px] border border-dashed border-field text-sm font-semibold text-accent hover:bg-accent-soft"
        >
          + Adicionar comunidade
        </button>
      )}

      {inactive.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer py-1 text-xs font-semibold text-muted hover:underline">
            {inactive.length} {inactive.length === 1 ? 'comunidade desativada' : 'comunidades desativadas'}
          </summary>
          <ul className="mt-1 rounded-xl border border-line bg-white px-3.5">
            {inactive.map((community) => (
              <li key={community.id} className="flex items-center justify-between gap-2 border-b border-line-soft py-2.5 text-muted last:border-b-0">
                <span>
                  {community.name} ({community.abbreviation})
                </span>
                {canEdit && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => run(() => setCommunityActive(community.id, true))}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Reativar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
