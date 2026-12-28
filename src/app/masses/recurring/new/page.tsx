import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getMassParishes } from '@/lib/data/mass';
import { getSession } from '@/lib/data/session';
import { todayInBrazil } from '@/lib/mass';
import { communityChoices, preselected } from '../../community-choices';
import { RecurrenceForm } from '../recurrence-form';

export const metadata: Metadata = { title: 'Nova missa recorrente' };

export default function NewRecurrencePage({ searchParams }: PageProps<'/masses/recurring/new'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <NewRecurrence searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewRecurrence({ searchParams }: Pick<PageProps<'/masses/recurring/new'>, 'searchParams'>) {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  const communities = communityChoices(await getMassParishes(session));

  return (
    <>
      <ScreenHeader
        title="Nova missa recorrente"
        subtitle="As datas entram no calendário com 12 meses de antecedência"
        backHref={typeof query.parish === 'string' ? `/masses/recurring?parish=${query.parish}` : '/masses/recurring'}
      />
      {communities.length > 0 ? (
        <RecurrenceForm
          key={session.id}
          communities={communities}
          recurrenceId={null}
          initial={{
            communityId: preselected(communities, query.parish, query.community),
            weekday: null,
            time: '',
            title: '',
            type: null,
            allVested: false,
            startsOn: todayInBrazil(),
            endsOn: '',
          }}
        />
      ) : (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança de comunidade cadastram missas.
        </p>
      )}
    </>
  );
}
