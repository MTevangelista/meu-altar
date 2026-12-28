import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { HorizonSync } from '@/app/masses/horizon-sync';
import { ParishTabs } from '@/app/masses/parish-tabs';
import { MonthNav } from '@/components/month-nav';
import {
  cardClassName,
  primaryButtonClassName,
  ScreenHeader,
  secondaryButtonClassName,
  sectionTitleClassName,
} from '@/components/ui';
import { isMassHorizonPending } from '@/lib/data/mass';
import {
  getMonthProgress,
  getRosterScopes,
  pickScope,
  type CommunityProgress,
  type MonthProgress,
  type ProgressMass,
} from '@/lib/data/roster';
import { formatDayMonth } from '@/lib/format';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { formatDayHeading, formatMonth, formatTime, isMonth, todayInBrazil } from '@/lib/mass';
import { MONTH_STATUS_LABELS, rosterHref, scheduleHref } from '@/lib/roster';
import { ActionButton } from '../action-button';
import { publishMonth, setCommunityMonthReady } from '../actions';
import { MinistryTabs } from '../ministry-tabs';

export const metadata: Metadata = { title: 'Andamento do mês' };

export default function ProgressPage({ searchParams }: PageProps<'/schedule/progress'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Progress searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Progress({ searchParams }: Pick<PageProps<'/schedule/progress'>, 'searchParams'>) {
  const [query, allScopes] = await Promise.all([searchParams, getRosterScopes()]);
  const { parishes, parish, ministries, scope } = pickScope(
    allScopes.filter((item) => item.isTeam),
    query.parish,
    query.ministry,
  );

  if (!parish || !scope) {
    return (
      <>
        <ScreenHeader title="Andamento do mês" />
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança de comunidade veem o andamento das escalas.
        </p>
      </>
    );
  }

  const currentMonth = todayInBrazil().slice(0, 7);
  const month = isMonth(query.month) ? query.month : currentMonth;
  const pending = await isMassHorizonPending(parish.id);
  const progress = pending ? null : await getMonthProgress(parish.id, scope.ministry, month);
  const href = (target: { ministry?: Ministry; month?: string }) =>
    scheduleHref({ parish: parish.id, ministry: scope.ministry, month, ...target }, '/schedule/progress');

  return (
    <>
      <ScreenHeader
        title="Andamento do mês"
        subtitle={`${MINISTRY_LABELS[scope.ministry]} · ${parish.name}`}
        backHref={scheduleHref({ parish: parish.id, ministry: scope.ministry, month })}
      />
      <ParishTabs parishes={parishes} selectedId={parish.id} path="/schedule/progress" />
      <MinistryTabs ministries={ministries} selected={scope.ministry} href={(ministry) => href({ ministry })} />
      <MonthNav month={month} currentMonth={currentMonth} href={(target) => href({ month: target })} />

      {!progress ? (
        <HorizonSync key={parish.id} parishId={parish.id} />
      ) : progress.communities.length === 0 ? (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Nenhuma missa em {formatMonth(month).toLowerCase()}.
        </p>
      ) : (
        <>
          <Summary progress={progress} parishId={parish.id} ministry={scope.ministry} month={month} />
          <Conflicts progress={progress} ministry={scope.ministry} />
          {progress.communities.map((community) => (
            <Community
              key={community.id}
              community={community}
              ministry={scope.ministry}
              month={month}
              published={progress.publishedAt !== null}
            />
          ))}
        </>
      )}
    </>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

// Quantas comunidades estão prontas e a publicação (RF-86, RF-108).
function Summary({
  progress,
  parishId,
  ministry,
  month,
}: {
  progress: MonthProgress;
  parishId: string;
  ministry: Ministry;
  month: string;
}) {
  const { communities, publishedAt, canPublish, missingDates, conflicts } = progress;
  const monthName = formatMonth(month).toLowerCase();
  const waiting = communities.filter((community) => community.status !== 'READY');
  const ready = `${communities.length - waiting.length} de ${plural(communities.length, 'comunidade pronta', 'comunidades prontas')}`;

  if (publishedAt) {
    return (
      <p className="rounded-[10px] bg-success-soft px-3 py-2.5 text-sm leading-relaxed text-success">
        Escala publicada em {formatDayMonth(publishedAt)} · {ready}. O que mudar agora já aparece para os servidores.
      </p>
    );
  }

  const missing = communities.reduce((total, community) => total + community.missing.length, 0);
  const vacancies = communities.reduce(
    (total, community) => total + community.vacancies.reduce((sum, mass) => sum + mass.count, 0),
    0,
  );
  const pendencies = [
    missing > 0 && plural(missing, 'missa sem escala', 'missas sem escala'),
    vacancies > 0 && plural(vacancies, 'vaga aberta', 'vagas abertas'),
    conflicts.length > 0 && plural(conflicts.length, 'conflito de horário', 'conflitos de horário'),
  ].filter(Boolean);

  return (
    <section className={`${cardClassName} flex flex-col gap-3`}>
      <p className="text-sm font-semibold">
        Escala de {monthName}: {ready}
      </p>
      {missingDates ? (
        <p className="text-xs leading-relaxed text-warning">
          As missas recorrentes deste mês ainda não foram todas geradas, por isso ele não pode ser publicado.
        </p>
      ) : !canPublish ? (
        <p className="text-xs leading-relaxed text-muted">
          A coordenação ou o Admin publica quando todas as comunidades estiverem prontas.
        </p>
      ) : waiting.length > 0 ? (
        <p className="text-xs leading-relaxed text-muted">
          Para publicar, falta marcar como pronta: {waiting.map((community) => community.abbreviation).join(', ')}.
        </p>
      ) : (
        <ActionButton
          action={publishMonth.bind(null, parishId, ministry, month)}
          confirmation={[
            `Publicar a escala de ${monthName}? Os servidores passam a ver o mês.`,
            pendencies.length > 0 && `Atenção: ${pendencies.join(', ')}.`,
          ]
            .filter(Boolean)
            .join('\n\n')}
          className={primaryButtonClassName}
        >
          Publicar escala do mês
        </ActionButton>
      )}
    </section>
  );
}

// Servidor em duas missas no mesmo horário (RF-86d).
function Conflicts({ progress, ministry }: { progress: MonthProgress; ministry: Ministry }) {
  if (progress.conflicts.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className={sectionTitleClassName}>CONFLITOS DE HORÁRIO · {progress.conflicts.length}</h2>
      <ul className="rounded-xl border border-warning/30 bg-warning-soft/40 px-3.5">
        {progress.conflicts.map((conflict) => (
          <li
            key={`${conflict.name}-${conflict.date}-${conflict.time}`}
            className="flex flex-col gap-1 border-b border-line-soft py-3 last:border-b-0"
          >
            <span className="text-sm">
              <strong>{conflict.name}</strong> <span className="text-muted">({conflict.abbreviation})</span>
            </span>
            <span className="text-xs text-muted">
              {formatDayHeading(conflict.date)} · {formatTime(conflict.time)}
            </span>
            <span className="flex flex-wrap gap-3">
              {conflict.masses.map((mass) => (
                <Link key={mass.id} href={rosterHref(mass.id, ministry)} className="text-[13px] font-semibold text-accent hover:underline">
                  Missa na {mass.community} →
                </Link>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const statusClassName = {
  NOT_STARTED: 'bg-line-soft text-muted',
  IN_PROGRESS: 'bg-warning-soft text-warning',
  READY: 'bg-success-soft text-success',
} as const;

function Community({
  community,
  ministry,
  month,
  published,
}: {
  community: CommunityProgress;
  ministry: Ministry;
  month: string;
  published: boolean;
}) {
  const ready = community.status === 'READY';
  const action = setCommunityMonthReady.bind(null, community.id, ministry, month, !ready);

  return (
    <section className={`${cardClassName} flex flex-col gap-3`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-bold">
          {community.name} <span className="font-normal text-muted">({community.abbreviation})</span>
        </h2>
        <span className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-bold ${statusClassName[community.status]}`}>
          {MONTH_STATUS_LABELS[community.status]}
        </span>
      </div>

      {community.needsReview && !ready && (
        <p className="text-xs leading-relaxed text-warning">
          Uma missa deste mês foi criada, restaurada ou mudou de data, horário ou comunidade depois que a escala foi marcada
          como pronta. Confira.
        </p>
      )}
      <p className="text-sm">
        {community.filled} de {plural(community.total, 'missa preenchida', 'missas preenchidas')}
      </p>
      <MassLinks title="Faltam" masses={community.missing} ministry={ministry} />
      <MassLinks title="Com vaga" masses={community.vacancies} ministry={ministry} />

      {community.canManage &&
        (!ready ? (
          <ActionButton
            action={action}
            confirmation={
              community.missing.length > 0
                ? `${plural(community.missing.length, 'missa está', 'missas estão')} sem escala. Marcar como pronta mesmo assim?`
                : undefined
            }
            className={secondaryButtonClassName}
          >
            Marcar como pronta
          </ActionButton>
        ) : (
          !published && (
            <ActionButton action={action} className={secondaryButtonClassName}>
              Reabrir
            </ActionButton>
          )
        ))}
    </section>
  );
}

function MassLinks({ title, masses, ministry }: { title: string; masses: ProgressMass[]; ministry: Ministry }) {
  if (masses.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted">{title}</span>
      <ul className="flex flex-col">
        {masses.map((mass) => (
          <li key={mass.id}>
            <Link href={rosterHref(mass.id, ministry)} className="flex justify-between gap-3 py-1 text-[13px] hover:underline">
              <span>
                {formatDayHeading(mass.date)} · {formatTime(mass.time)}
              </span>
              <span aria-hidden="true" className="text-accent">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
