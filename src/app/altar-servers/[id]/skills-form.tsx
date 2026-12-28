'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import { ToggleChips } from '@/components/toggle-chips';
import { ErrorAlert, primaryButtonClassName, SuccessAlert } from '@/components/ui';
import type { Skill } from '@/lib/data/altar-server';
import { setAltarServerSkills } from './actions';

type Props = {
  altarServerId: string;
  version: string;
  // Só as que este servidor pode receber.
  skills: Skill[];
  assignedSkillIds: string[];
  isMasterOfCeremonies: boolean;
};

export function SkillsForm({ altarServerId, version, skills, assignedSkillIds, isMasterOfCeremonies }: Props) {
  // O rascunho vale enquanto o cadastro não muda; depois de uma gravação, volta ao que está salvo.
  const [draft, setDraft] = useState<{ version: string; selected: ReadonlySet<string> }>({
    version,
    selected: new Set(assignedSkillIds),
  });
  const selected = draft.version === version ? draft.selected : new Set(assignedSkillIds);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  // A navegação guarda o estado da tela: sem isto, o aviso de uma gravação antiga reapareceria na volta.
  useLayoutEffect(
    () => () => {
      setSaved(false);
      setError(null);
    },
    [],
  );

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSaved(false);
    setDraft({ version, selected: next });
  }

  function save() {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      // Só o que está na tela: uma função que sumiu (ex.: mudou o cargo) não volta escondida.
      const skillIds = skills.filter((skill) => selected.has(skill.id)).map((skill) => skill.id);
      const result = await setAltarServerSkills(altarServerId, skillIds);
      if (result.error) setError(result.error);
      else setSaved(true);
    });
  }

  const groups = isMasterOfCeremonies
    ? [
        { title: 'Funções de cerimoniário', skills: skills.filter((skill) => skill.masterOfCeremoniesOnly) },
        { title: 'Funções de coroinha', skills: skills.filter((skill) => !skill.masterOfCeremoniesOnly) },
      ]
    : [{ title: null, skills }];

  return (
    <div className="flex flex-col gap-3">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {groups.map((group) => (
        <div key={group.title ?? 'all'} className="flex flex-col gap-1.5">
          {group.title && <span className="text-xs font-semibold text-muted">{group.title}</span>}
          <ToggleChips options={group.skills} selected={selected} onToggle={toggle} />
        </div>
      ))}
      <button type="button" onClick={save} disabled={isPending} className={primaryButtonClassName}>
        {isPending ? 'Salvando…' : 'Salvar habilidades'}
      </button>
      {saved && <SuccessAlert>Habilidades salvas.</SuccessAlert>}
    </div>
  );
}
