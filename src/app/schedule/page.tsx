import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { HorizonSync } from '@/app/masses/horizon-sync';
import { chipClassName, ParishTabs } from '@/app/masses/parish-tabs';
import { AllVestedBadge, CanceledBadge } from '@/components/mass-badges';
import { MonthNav } from '@/components/month-nav';
import { cardClassName, ScreenHeader, secondaryButtonClassName } from '@/components/ui';
import { isMassHorizonPending } from '@/lib/data/mass';
import { getRosterMonth, getRosterScopes, pickScope, type RosterMass, type RosterServer } from '@/lib/data/roster';
import { formatDayMonth } from '@/lib/format';
import { MINISTRY_LABELS } from '@/lib/labels';
import { formatDayHeading, formatMonth, formatTime, isMonth, todayInBrazil } from '@/lib/mass';
import { rosterHref, scheduleHref, type ScheduleQuery } from '@/lib/roster';
import { ExportButtons } from './export-buttons';
import { MinistryTabs } from './ministry-tabs';
import { ServerFilter } from './server-filter';

export const metadata: Metadata = { title: 'Escala' };

export default function SchedulePage({ searchParams }: PageProps<'/schedule'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Schedule searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Schedule({ searchParams }: Pick<PageProps<'/schedule'>, 'searchParams'>) {
  const [query, scopes] = await Promise.all([searchParams, getRosterScopes()]);
  const { parishes, parish, ministries, scope } = pickScope(scopes, query.parish, query.ministry);

  if (!parish || !scope) {
    return (
      <>
        <ScreenHeader title="Escala" />
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          A escala aparece para a equipe da paróquia e para os servidores e responsáveis.
        </p>
      </>
    );
  }

  const currentMonth = todayInBrazil().slice(0, 7);
  const month = isMonth(query.month) ? query.month : currentMonth;
  // Missas recorrentes com datas faltando: o mês só aparece depois de completado. Só a equipe completa.
  const pending = scope.isTeam && (await isMassHorizonPending(parish.id));
  const { publishedAt, masses, servers } = await getRosterMonth(parish.id, scope.ministry, month);

  const server = servers.find((item) => item.id === query.server);
  const communities = [
    ...new Map(
      masses.map((mass) => [
        mass.communityId,
        { id: mass.communityId, name: mass.communityName, abbreviation: mass.communityAbbreviation },
      ]),
    ).values(),
  ];
  const community = communities.find((item) => item.id === query.community);
  const filters: ScheduleQuery = {
    parish: parish.id,
    ministry: scope.ministry,
    month,
    community: community?.id,
    server: server?.id,
  };

  const shown = masses.filter(
    (mass) =>
      (!community || mass.communityId === community.id) &&
      (!server || mass.entries.some((entry) => entry.serverId === server.id) || isSummoned(mass, server)),
  );
  const hidden = !scope.isTeam && !publishedAt;

  return (
    <>
      <ScreenHeader title="Escala" subtitle={`${MINISTRY_LABELS[scope.ministry]} · ${parish.name}`} />

      <ParishTabs parishes={parishes} selectedId={parish.id} path="/schedule" />
      <MinistryTabs
        ministries={ministries}
        selected={scope.ministry}
        href={(ministry) => scheduleHref({ parish: parish.id, ministry, month })}
      />

      {scope.isTeam && (
        <Link
          href={scheduleHref({ parish: parish.id, ministry: scope.ministry, month }, '/schedule/progress')}
          className={secondaryButtonClassName}
        >
          Andamento do mês
        </Link>
      )}

      <MonthNav
        month={month}
        currentMonth={currentMonth}
        href={(target) => scheduleHref({ ...filters, month: target, server: query.server ? String(query.server) : undefined })}
      />

      {publishedAt ? (
        <p className="rounded-[10px] bg-success-soft px-3 py-2.5 text-xs leading-relaxed text-success">
          Escala publicada em {formatDayMonth(publishedAt)}.
        </p>
      ) : (
        scope.isTeam && (
          <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
            Rascunho: os servidores só veem este mês depois de publicado.
          </p>
        )
      )}

      {communities.length > 1 && (
        <nav aria-label="Comunidade" className="flex flex-wrap gap-2">
          <Link
            href={scheduleHref({ ...filters, community: undefined })}
            aria-current={community ? undefined : 'true'}
            className={chipClassName(!community)}
          >
            Todas
          </Link>
          {communities.map((item) => (
            <Link
              key={item.id}
              href={scheduleHref({ ...filters, community: item.id })}
              title={item.name}
              aria-current={item.id === community?.id ? 'true' : undefined}
              className={chipClassName(item.id === community?.id)}
            >
              {item.abbreviation}
            </Link>
          ))}
        </nav>
      )}

      {!hidden && servers.length > 0 && <ServerFilter servers={servers} query={filters} />}

      {/* Só o mês publicado vai para o grupo; o filtro por servidor não vale para o arquivo. */}
      {publishedAt && !pending && masses.some((mass) => !community || mass.communityId === community.id) && (
        <ExportButtons
          query={new URLSearchParams({
            parish: parish.id,
            ministry: scope.ministry,
            month,
            ...(community && { community: community.id }),
          }).toString()}
        />
      )}

      {pending ? (
        <HorizonSync key={parish.id} parishId={parish.id} />
      ) : shown.length === 0 ? (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          {hidden
            ? `A escala de ${formatMonth(month).toLowerCase()} ainda não foi publicada.`
            : masses.length === 0
              ? `Nenhuma missa em ${formatMonth(month).toLowerCase()}.`
              : 'Nenhuma missa com esses filtros.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((mass) => (
            <MassCard
              key={mass.id}
              mass={mass}
              server={server}
              excused={communities.filter((item) => mass.excusedCommunityIds.includes(item.id))}
              editHref={scope.isTeam && mass.canEdit && !mass.canceled ? rosterHref(mass.id, scope.ministry) : null}
            />
          ))}
        </ul>
      )}
    </>
  );
}

// Todos de Vestes: convocado, a não ser que a comunidade de origem tenha sido dispensada (RF-84).
function isSummoned(mass: RosterMass, server: RosterServer): boolean {
  return mass.allVested && !mass.canceled && !mass.excusedCommunityIds.includes(server.communityId);
}

function MassCard({
  mass,
  server,
  excused,
  editHref,
}: {
  mass: RosterMass;
  server: RosterServer | undefined;
  excused: { id: string; abbreviation: string }[];
  editHref: string | null;
}) {
  const hasRoster = mass.group !== null || mass.entries.length > 0;
  const summonedOnly = server && isSummoned(mass, server) && !mass.entries.some((entry) => entry.serverId === server.id);

  return (
    <li className={`flex flex-col gap-3 rounded-[14px] border border-line p-3.5 ${mass.canceled ? 'bg-line-soft/50' : 'bg-white'}`}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={`text-xs font-bold text-muted ${mass.canceled ? 'line-through' : ''}`}>
            {formatDayHeading(mass.date)} · {formatTime(mass.time)}
          </span>
          <h2 className={`text-[15px] font-bold ${mass.canceled ? 'text-muted line-through' : ''}`}>{mass.title ?? 'Missa'}</h2>
          <span className="text-xs text-muted">{mass.communityName}</span>
          {(mass.canceled || mass.allVested) && (
            <span className="flex flex-wrap gap-1.5">
              {mass.canceled ? <CanceledBadge /> : <AllVestedBadge />}
            </span>
          )}
        </div>
        <span title={mass.communityName} className="rounded-md bg-accent-soft px-2 py-1 text-[13px] font-bold text-accent">
          {mass.communityAbbreviation}
        </span>
      </div>

      {mass.group !== null && <p className="border-t border-line-soft pt-3 text-sm font-semibold">{mass.group}</p>}
      {mass.entries.length > 0 && (
        <ul className="border-t border-line-soft pt-1">
          {mass.entries.map((entry) => (
            <li
              key={entry.id}
              className={`flex items-baseline justify-between gap-3 py-1.5 text-sm ${
                server && entry.serverId === server.id ? '-mx-2 rounded-lg bg-accent-soft px-2' : ''
              }`}
            >
              <span className="min-w-0">
                {entry.name ? (
                  <>
                    <strong className={entry.vacant ? 'text-muted line-through' : ''}>{entry.name}</strong>{' '}
                    <span className="text-muted">({entry.abbreviation})</span>
                  </>
                ) : null}
                {entry.vacant && (
                  <span className={`rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning ${entry.name ? 'ml-1.5' : ''}`}>
                    VAGA
                  </span>
                )}
              </span>
              <span className="text-right text-[13px] text-muted">
                {entry.skills.map((skill) => skill.name).join(' / ')}
              </span>
            </li>
          ))}
        </ul>
      )}

      {summonedOnly && (
        <p className="rounded-lg bg-accent-soft px-2 py-1.5 text-sm">
          <strong>{server.name}</strong> <span className="text-muted">({server.abbreviation})</span> · presença — de vestes
        </p>
      )}
      {mass.allVested && !mass.canceled && excused.length > 0 && (
        <p className="text-xs text-muted">Comunidades dispensadas: {excused.map((item) => item.abbreviation).join(', ')}</p>
      )}
      {/* No Todos de Vestes, só quem monta precisa saber que ainda falta dar as funções. */}
      {!hasRoster && !mass.canceled && (!mass.allVested || editHref) && <p className="border-t border-line-soft pt-3 text-xs text-muted">Sem escala ainda.</p>}

      {editHref && (
        <Link href={editHref} className="self-start text-[13px] font-semibold text-accent hover:underline">
          {hasRoster ? 'Editar escala' : 'Montar escala'} →
        </Link>
      )}
    </li>
  );
}
