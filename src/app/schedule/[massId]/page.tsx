import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { chipClassName } from '@/app/masses/parish-tabs';
import { AllVestedBadge, CanceledBadge } from '@/components/mass-badges';
import { cardClassName, ScreenHeader, secondaryButtonClassName, sectionTitleClassName } from '@/components/ui';
import { getCandidates, getMassRoster, getRosterScopes, type MassRoster } from '@/lib/data/roster';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { formatDayHeading, formatTime } from '@/lib/mass';
import { rosterHref, scheduleHref } from '@/lib/roster';
import { ActionButton } from '../action-button';
import { setCommunityMonthReady } from '../actions';
import { MinistryTabs } from '../ministry-tabs';
import { CallCommunities } from './call-communities';
import { CandidateList } from './candidate-list';
import { GroupForm } from './group-form';
import { RosterEntries } from './roster-entries';

export const metadata: Metadata = { title: 'Montar escala' };

export default function RosterPage({ params, searchParams }: PageProps<'/schedule/[massId]'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Roster params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const noticeClassName = 'rounded-[10px] px-3 py-2.5 text-xs leading-relaxed';

async function Roster({ params, searchParams }: PageProps<'/schedule/[massId]'>) {
  const [{ massId }, query, scopes] = await Promise.all([params, searchParams, getRosterScopes()]);
  const teamScopes = scopes.filter((scope) => scope.isTeam);
  const ministry = teamScopes.find((scope) => scope.ministry === query.ministry)?.ministry ?? teamScopes[0]?.ministry;
  const mass = await getMassRoster(massId, ministry ?? 'ALTAR_SERVERS');

  const ministries = teamScopes.filter((scope) => scope.parishId === mass.parishId).map((scope) => scope.ministry);
  const current = ministry as Ministry;
  const month = mass.date.slice(0, 7);
  // Pronto e ainda não publicado: só muda depois de reaberto (RF-86a).
  const locked = mass.monthStatus === 'READY' && !mass.published;
  const canEdit = mass.canEdit && !mass.canceled && !locked;

  return (
    <>
      <ScreenHeader
        title={mass.title ?? 'Missa'}
        subtitle={`${formatDayHeading(mass.date)} · ${formatTime(mass.time)} · ${mass.communityName}`}
        backHref={scheduleHref({ parish: mass.parishId, ministry: current, month })}
      />
      <MinistryTabs ministries={ministries} selected={current} href={(item) => rosterHref(massId, item)} />
      {(mass.canceled || mass.allVested) && (
        <span className="flex flex-wrap gap-1.5">{mass.canceled ? <CanceledBadge /> : <AllVestedBadge />}</span>
      )}

      {mass.canceled ? (
        <p role="status" className={`${noticeClassName} bg-danger-soft text-danger`}>
          Missa cancelada: a escala fica guardada como está.
        </p>
      ) : !mass.canEdit ? (
        <p className={`${noticeClassName} bg-line-soft text-muted`}>
          Só o Admin, a coordenação e a liderança da comunidade {mass.communityName} montam esta escala.
        </p>
      ) : locked ? (
        <div className={`${cardClassName} flex flex-col gap-3 text-sm`}>
          <p>Este mês está marcado como pronto. Reabra para mudar a escala.</p>
          <ActionButton
            action={setCommunityMonthReady.bind(null, mass.communityId, current, month, false)}
            className={secondaryButtonClassName}
          >
            Reabrir o mês
          </ActionButton>
        </div>
      ) : (
        mass.published && (
          <p className={`${noticeClassName} bg-success-soft text-success`}>
            Escala publicada: o que você mudar já aparece para os servidores.
          </p>
        )
      )}

      <section className="flex flex-col gap-2">
        <h2 className={sectionTitleClassName}>ESCALA · {MINISTRY_LABELS[current].toUpperCase()}</h2>
        {mass.group !== null ? (
          <p className={`${cardClassName} text-sm font-semibold`}>{mass.group}</p>
        ) : (
          <RosterEntries
            massId={mass.id}
            ministry={current}
            revision={mass.revision}
            entries={mass.entries}
            skills={mass.skills}
            canEdit={canEdit}
          />
        )}
      </section>

      {mass.allVested && !mass.canceled && (
        <section className="flex flex-col gap-2">
          <h2 className={sectionTitleClassName}>CONVOCADOS DE VESTES</h2>
          <p className="text-xs leading-relaxed text-muted">
            Todos os servidores ativos da pastoral são convocados, mesmo sem função. Desmarque uma comunidade para dispensá-la.
          </p>
          {canEdit ? (
            <CallCommunities massId={mass.id} ministry={current} communities={mass.communities} />
          ) : (
            <p className={`${cardClassName} text-sm`}>
              {mass.communities.filter((item) => !item.excused).map((item) => item.name).join(', ')}
            </p>
          )}
        </section>
      )}

      {canEdit && mass.group === null && <AddServer mass={mass} ministry={current} query={query} />}

      {canEdit && mass.entries.length === 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={sectionTitleClassName}>OU ATRIBUIR A UM GRUPO</h2>
          <GroupForm massId={mass.id} ministry={current} revision={mass.revision} group={mass.group} />
        </section>
      )}
    </>
  );
}

// Escolhe as funções e depois o servidor, na ordem de sugestão (RF-81, RF-91).
async function AddServer({
  mass,
  ministry,
  query,
}: {
  mass: MassRoster;
  ministry: Ministry;
  query: Awaited<PageProps<'/schedule/[massId]'>['searchParams']>;
}) {
  const requested = typeof query.f === 'string' ? query.f.split(',') : [];
  const picked = mass.skills.filter((skill) => requested.includes(skill.id));
  const pickedIds = picked.map((skill) => skill.id);
  const showAll = query.all === '1';
  const candidates = picked.length > 0 ? await getCandidates(mass.id, ministry, pickedIds) : [];
  const shown = showAll ? candidates : candidates.filter((candidate) => candidate.eligible);
  const hiddenCount = candidates.length - shown.length;

  return (
    <section className="flex flex-col gap-3">
      <h2 className={sectionTitleClassName}>ADICIONAR SERVIDOR</h2>
      <p className="text-xs text-muted">Marque uma ou mais funções:</p>
      <div className="flex flex-wrap gap-2">
        {mass.skills.map((skill) => {
          const selected = pickedIds.includes(skill.id);
          const next = selected ? pickedIds.filter((id) => id !== skill.id) : [...pickedIds, skill.id];
          return (
            <Link
              key={skill.id}
              href={rosterHref(mass.id, ministry, { skillIds: next, showAll })}
              replace
              scroll={false}
              aria-current={selected ? 'true' : undefined}
              className={chipClassName(selected)}
            >
              {selected && '✓ '}
              {skill.name}
            </Link>
          );
        })}
      </div>

      {picked.length > 0 && (
        <>
          <p className="text-xs leading-relaxed text-muted">
            <strong>12 meses:</strong> vezes que fez as funções marcadas nos 12 meses até o mês desta missa.{' '}
            <strong>No mês:</strong> outras missas deste mês em que já está, em qualquer função e comunidade. Primeiro quem é
            da {mass.communityAbbreviation} e fez menos.
          </p>
          <Link
            href={rosterHref(mass.id, ministry, { skillIds: pickedIds, showAll: !showAll })}
            replace
            scroll={false}
            className="self-start text-[13px] font-semibold text-accent hover:underline"
          >
            {showAll ? 'Só quem atende ao filtro' : `Ignorar o filtro${hiddenCount > 0 ? ` (mais ${hiddenCount})` : ''}`}
          </Link>
          {shown.length === 0 ? (
            <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
              {candidates.length === 0
                ? 'Não há mais servidores para essas funções.'
                : 'Ninguém tem as funções, serve nesta comunidade e está disponível neste dia e turno.'}
            </p>
          ) : (
            <CandidateList
              key={pickedIds.join(',')}
              massId={mass.id}
              ministry={ministry}
              revision={mass.revision}
              candidates={shown}
              skills={picked}
              communityAbbreviation={mass.communityAbbreviation}
            />
          )}
        </>
      )}
    </section>
  );
}
