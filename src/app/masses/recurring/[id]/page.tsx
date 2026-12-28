import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getMassParishes, getRecurrence } from '@/lib/data/mass';
import { getSession } from '@/lib/data/session';
import { formatDate } from '@/lib/format';
import { addDays, describeRecurrence, todayInBrazil } from '@/lib/mass';
import { communityChoices } from '../../community-choices';
import { RecurrenceForm } from '../recurrence-form';
import { EndRecurrence } from './end-recurrence';

export const metadata: Metadata = { title: 'Missa recorrente' };

export default function RecurrencePage({ params }: PageProps<'/masses/recurring/[id]'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <EditRecurrence params={params} />
      </Suspense>
    </main>
  );
}

async function EditRecurrence({ params }: Pick<PageProps<'/masses/recurring/[id]'>, 'params'>) {
  const [{ id }, session] = await Promise.all([params, getSession()]);
  const [recurrence, parishes] = await Promise.all([getRecurrence(id), getMassParishes(session)]);

  const parish = parishes.find((item) => item.communities.some((community) => community.id === recurrence.communityId));
  const community = parish?.communities.find((item) => item.id === recurrence.communityId);
  const communities = communityChoices(parishes).filter((item) => item.parishId === parish?.id);
  const today = todayInBrazil();
  const ended = recurrence.endsOn !== null && recurrence.endsOn < today;

  return (
    <>
      <ScreenHeader
        title={describeRecurrence(recurrence.weekday, recurrence.time)}
        subtitle={[recurrence.title, community?.name].filter(Boolean).join(' · ')}
        backHref={parish ? `/masses/recurring?parish=${parish.id}` : '/masses/recurring'}
      />

      {ended && (
        <p role="status" className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-sm leading-relaxed text-warning">
          Encerrada em {formatDate(recurrence.endsOn!)}. Para voltar a ter missas, mude ou apague o fim e salve.
        </p>
      )}

      {!community?.canManage ? (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança da comunidade alteram esta missa recorrente.
        </p>
      ) : (
        <>
          <p className="rounded-[10px] bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-dark">
            As mudanças valem para as próximas datas. As que você alterou ou cancelou, as que têm escala e as que já
            passaram ficam como estão.
          </p>
          {!community.active && (
            <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
              A comunidade {community.name} está desativada: não há datas novas. Para salvar mudanças, escolha outra.
            </p>
          )}

          <RecurrenceForm
            communities={communities}
            recurrenceId={recurrence.id}
            initial={{
              communityId: community.active ? community.id : '',
              weekday: recurrence.weekday,
              time: recurrence.time,
              title: recurrence.title ?? '',
              type: recurrence.type,
              allVested: recurrence.allVested,
              startsOn: recurrence.startsOn,
              endsOn: recurrence.endsOn ?? '',
            }}
          />

          {!ended && (
            <section className="flex flex-col gap-2">
              <h2 className={sectionTitleClassName}>ENCERRAR</h2>
              <EndRecurrence
                key={recurrence.endsOn}
                recurrenceId={recurrence.id}
                today={today}
                yesterday={addDays(today, -1)}
                endsOn={recurrence.endsOn}
              />
            </section>
          )}
        </>
      )}
    </>
  );
}
