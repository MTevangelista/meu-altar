'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import { ToggleChips } from '@/components/toggle-chips';
import { cardClassName, ErrorAlert, smallButtonClassName } from '@/components/ui';
import type { MassRoster, RosterEntry } from '@/lib/data/roster';
import { toggled } from '@/lib/form';
import type { Ministry } from '@/lib/labels';
import { moveRosterEntry, removeRosterEntry, saveRosterEntry, type RosterActionResult } from '../actions';

type Props = {
  massId: string;
  ministry: Ministry;
  revision: string | null;
  entries: RosterEntry[];
  skills: MassRoster['skills'];
  canEdit: boolean;
};

export function RosterEntries({ massId, ministry, revision, entries, skills, canEdit }: Props) {
  // Funções em edição. Vale enquanto a escala não muda: depois de qualquer gravação, fecha.
  const [draft, setDraft] = useState<{ entryId: string; revision: string | null; skillIds: ReadonlySet<string> } | null>(null);
  const editing = draft && draft.revision === revision ? draft : null;
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useLayoutEffect(
    () => () => {
      setError(null);
      setDraft(null);
    },
    [],
  );

  function run(action: () => Promise<RosterActionResult>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
    });
  }

  function saveSkills(entry: RosterEntry, skillIds: ReadonlySet<string>) {
    const picked = [...skillIds];
    // Função que a pessoa ainda não tinha na escala nem tem registrada: só com confirmação.
    const unknown = skills.filter(
      (skill) =>
        skillIds.has(skill.id) &&
        !entry.registeredSkillIds.includes(skill.id) &&
        !entry.skills.some((current) => current.id === skill.id),
    );
    if (
      unknown.length > 0 &&
      !confirm(`${entry.name} não tem registrada: ${unknown.map((skill) => skill.name).join(', ')}. Escalar mesmo assim?`)
    ) {
      return;
    }
    run(() => saveRosterEntry(massId, ministry, revision, entry.serverId!, picked, unknown.length > 0));
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {entries.length === 0 ? (
        <p className={`${cardClassName} text-sm text-muted`}>Nenhum servidor nesta missa.</p>
      ) : (
        <ol className="rounded-xl border border-line bg-white px-3.5">
          {entries.map((entry, index) => {
            const isEditing = editing?.entryId === entry.id;
            // Funções que este servidor pode receber, mais as que já estão nesta linha.
            const options = skills.filter(
              (skill) =>
                !skill.masterOfCeremoniesOnly ||
                entry.role === 'MASTER_OF_CEREMONIES' ||
                entry.skills.some((current) => current.id === skill.id),
            );
            return (
              <li key={entry.id} className="flex flex-col gap-2 border-b border-line-soft py-3 last:border-b-0">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm">
                      <strong className={entry.vacant ? 'text-muted line-through' : ''}>{entry.name}</strong>{' '}
                      <span className="text-muted">({entry.abbreviation})</span>
                    </span>
                    <span className="text-xs text-muted">{entry.skills.map((skill) => skill.name).join(' / ')}</span>
                    {entry.vacant && (
                      <span className="text-xs font-semibold text-warning">
                        Cadastro desativado: a vaga está aberta. Remova e escale outra pessoa.
                      </span>
                    )}
                  </span>
                  {canEdit && entries.length > 1 && (
                    <span className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        aria-label={`Subir ${entry.name}`}
                        disabled={isPending || index === 0}
                        onClick={() => run(() => moveRosterEntry(entry.id, revision, true))}
                        className={smallButtonClassName}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`Descer ${entry.name}`}
                        disabled={isPending || index === entries.length - 1}
                        onClick={() => run(() => moveRosterEntry(entry.id, revision, false))}
                        className={smallButtonClassName}
                      >
                        ↓
                      </button>
                    </span>
                  )}
                </div>

                {canEdit && isEditing && (
                  <>
                    <ToggleChips
                      options={options}
                      selected={editing.skillIds}
                      onToggle={(skillId) => setDraft({ ...editing, skillIds: toggled(editing.skillIds, skillId) })}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isPending || editing.skillIds.size === 0}
                        onClick={() => saveSkills(entry, editing.skillIds)}
                        className={`${smallButtonClassName} border-accent! text-accent!`}
                      >
                        Salvar funções
                      </button>
                      <button type="button" onClick={() => setDraft(null)} className={smallButtonClassName}>
                        Fechar
                      </button>
                    </div>
                  </>
                )}
                {canEdit && !isEditing && (
                  <div className="flex gap-2">
                    {!entry.vacant && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          setDraft({ entryId: entry.id, revision, skillIds: new Set(entry.skills.map((skill) => skill.id)) })
                        }
                        className={smallButtonClassName}
                      >
                        Funções
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        if (confirm(`Tirar ${entry.name} desta missa?`)) run(() => removeRosterEntry(entry.id, revision));
                      }}
                      className={`${smallButtonClassName} text-danger!`}
                    >
                      Remover
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
