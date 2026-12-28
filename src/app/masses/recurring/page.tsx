import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, primaryButtonClassName, ScreenHeader, sectionTitleClassName, SuccessAlert } from '@/components/ui';
import { getMassParishes, getRecurrences, type MassParish, type Recurrence } from '@/lib/data/mass';
import { getSession } from '@/lib/data/session';
import { formatDate } from '@/lib/format';
import { describeRecurrence, todayInBrazil } from '@/lib/mass';
import { ParishTabs } from '../parish-tabs';

export const metadata: Metadata = { title: 'Missas recorrentes' };

export default function RecurringMassesPage({ searchParams }: PageProps<'/masses/recurring'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <RecurringMasses searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function RecurringMasses({ searchParams }: Pick<PageProps<'/masses/recurring'>, 'searchParams'>) {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  const parishes = await getMassParishes(session);
  const parish = parishes.find((item) => item.id === query.parish) ?? parishes[0];
  const recurrences = await getRecurrences(parish?.communities.map((community) => community.id) ?? []);

  const today = todayInBrazil();
  const ongoing = recurrences.filter((recurrence) => !recurrence.endsOn || recurrence.endsOn >= today);
  const ended = recurrences.filter((recurrence) => recurrence.endsOn && recurrence.endsOn < today);
  const canCreate = parish?.communities.some((community) => community.canManage && community.active);

  return (
    <>
      <ScreenHeader
        title="Missas recorrentes"
        subtitle={parish?.name}
        backHref={parish ? `/masses?parish=${parish.id}` : '/'}
      />

      {query.saved === '1' && <SuccessAlert>Missa recorrente salva. As datas já estão no calendário.</SuccessAlert>}

      {parish && <ParishTabs parishes={parishes} selectedId={parish.id} path="/masses/recurring" />}

      {canCreate && (
        <Link href={`/masses/recurring/new?parish=${parish.id}`} className={primaryButtonClassName}>
          Nova missa recorrente
        </Link>
      )}

      {parish && ongoing.length === 0 && (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Nenhuma missa recorrente em andamento. Cadastre uma vez, como “toda terça às 19h”, e as datas entram no
          calendário.
        </p>
      )}

      {parish && ongoing.length > 0 && <Group title="EM ANDAMENTO" recurrences={ongoing} parish={parish} />}
      {parish && ended.length > 0 && <Group title="ENCERRADAS" recurrences={ended} parish={parish} />}
    </>
  );
}

function Group({ title, recurrences, parish }: { title: string; recurrences: Recurrence[]; parish: MassParish }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className={sectionTitleClassName}>{title}</h2>
      <ul className="flex flex-col gap-2">
        {recurrences.map((recurrence) => {
          const community = parish.communities.find((item) => item.id === recurrence.communityId)!;
          const content = (
            <>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <strong className="text-sm">{describeRecurrence(recurrence.weekday, recurrence.time)}</strong>
                {recurrence.title && <span className="text-[13px]">{recurrence.title}</span>}
                <span className="text-xs text-muted">
                  {recurrence.endsOn
                    ? `De ${formatDate(recurrence.startsOn)} até ${formatDate(recurrence.endsOn)}`
                    : `Desde ${formatDate(recurrence.startsOn)}`}
                  {!community.active && ' · comunidade desativada'}
                </span>
                {recurrence.allVested && (
                  <span className="self-start rounded-md bg-accent px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] text-white">
                    TODOS DE VESTES
                  </span>
                )}
              </span>
              <span title={community.name} className="rounded-md bg-accent-soft px-2 py-1 text-[13px] font-bold text-accent">
                {community.abbreviation}
              </span>
            </>
          );
          const className = 'flex items-start gap-3 rounded-[14px] border border-line bg-white p-3.5';
          return (
            <li key={recurrence.id}>
              {community.canManage ? (
                <Link
                  href={`/masses/recurring/${recurrence.id}`}
                  className={`${className} hover:border-accent/40 hover:bg-line-soft`}
                >
                  {content}
                </Link>
              ) : (
                <div className={className}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
