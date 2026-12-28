'use client';

import { useLayoutEffect, useState, useTransition } from 'react';
import { ErrorAlert, smallButtonClassName } from '@/components/ui';
import type { Candidate, MassRoster } from '@/lib/data/roster';
import type { Ministry } from '@/lib/labels';
import { saveRosterEntry } from '../actions';

type Props = {
  massId: string;
  ministry: Ministry;
  revision: string | null;
  candidates: Candidate[];
  // As funções marcadas, na ordem da escala.
  skills: MassRoster['skills'];
  communityAbbreviation: string;
};

export function CandidateList({ massId, ministry, revision, candidates, skills, communityAbbreviation }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useLayoutEffect(() => () => setError(null), []);

  // O que falta para a pessoa atender ao filtro.
  function reasons(candidate: Candidate): string[] {
    const missing = skills.filter((skill) => candidate.missingSkillIds.includes(skill.id));
    return [
      missing.length > 0 && `sem a função ${missing.map((skill) => skill.name).join(', ')}`,
      !candidate.servesCommunity && `não serve na ${communityAbbreviation}`,
      !candidate.available && 'sem disponibilidade neste dia e turno',
    ].filter((reason): reason is string => Boolean(reason));
  }

  function add(candidate: Candidate) {
    const warnings = [
      ...reasons(candidate),
      candidate.conflict && `já está em outra missa no mesmo horário (${candidate.conflict})`,
    ].filter(Boolean);
    if (warnings.length > 0 && !confirm(`${candidate.name}: ${warnings.join('; ')}. Escalar mesmo assim?`)) return;
    setError(null);
    startTransition(async () => {
      const result = await saveRosterEntry(
        massId,
        ministry,
        revision,
        candidate.id,
        skills.map((skill) => skill.id),
        candidate.missingSkillIds.length > 0,
      );
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <ul className="rounded-xl border border-line bg-white px-3.5">
        {candidates.map((candidate) => (
          <li key={candidate.id} className="flex items-center justify-between gap-3 border-b border-line-soft py-3 last:border-b-0">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm">
                <strong>{candidate.name}</strong> <span className="text-muted">({candidate.abbreviation})</span>
              </span>
              <span className="text-xs text-muted">
                12 meses: <strong className="text-ink">{candidate.skillCount}×</strong> · no mês:{' '}
                <strong className="text-ink">{candidate.monthCount}</strong>
              </span>
              {candidate.conflict && (
                <span className="text-xs font-semibold text-warning">Já está na {candidate.conflict} neste horário</span>
              )}
              {!candidate.eligible && <span className="text-xs text-warning">{reasons(candidate).join(' · ')}</span>}
            </span>
            <button
              type="button"
              aria-label={`Escalar ${candidate.name}`}
              disabled={isPending}
              onClick={() => add(candidate)}
              className={`${smallButtonClassName} shrink-0`}
            >
              Escalar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
