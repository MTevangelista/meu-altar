import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getMass, getMassParishes } from '@/lib/data/mass';
import { getSession } from '@/lib/data/session';
import { formatDate } from '@/lib/format';
import { formatDayHeading, formatTime, todayInBrazil } from '@/lib/mass';
import { communityChoices } from '../community-choices';
import { MassForm } from '../mass-form';
import { MassStatus } from './mass-status';

export const metadata: Metadata = { title: 'Missa' };

export default function MassPage({ params }: PageProps<'/masses/[id]'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <EditMass params={params} />
      </Suspense>
    </main>
  );
}

async function EditMass({ params }: Pick<PageProps<'/masses/[id]'>, 'params'>) {
  const [{ id }, session] = await Promise.all([params, getSession()]);
  const [mass, parishes] = await Promise.all([getMass(id), getMassParishes(session)]);

  const parish = parishes.find((item) => item.id === mass.parishId);
  const canManage = parish?.communities.some((item) => item.id === mass.community.id && item.canManage) ?? false;
  // Só as da mesma paróquia: a missa não muda de paróquia.
  const communities = communityChoices(parishes).filter((item) => item.parishId === mass.parishId);
  const today = todayInBrazil();
  const month = mass.date.slice(0, 7);

  return (
    <>
      <ScreenHeader
        title={mass.title ?? 'Missa'}
        subtitle={`${formatDayHeading(mass.date)} · ${formatTime(mass.time)} · ${mass.community.abbreviation}`}
        backHref={`/masses?parish=${mass.parishId}&month=${month}`}
      />

      {mass.canceled && (
        <p role="status" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm text-danger">
          Missa cancelada.
        </p>
      )}

      {!canManage ? (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança da comunidade {mass.community.name} alteram esta missa.
        </p>
      ) : (
        <>
          {mass.recurrenceId && (
            <p className="rounded-[10px] bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-dark">
              Esta é uma data de uma missa recorrente: o que você mudar aqui vale só para este dia.{' '}
              <Link href={`/masses/recurring/${mass.recurrenceId}`} className="font-semibold underline">
                Ver a recorrente
              </Link>
            </p>
          )}
          {!mass.community.active && (
            <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
              A comunidade {mass.community.name} está desativada. Para salvar mudanças, escolha outra.
            </p>
          )}

          <MassForm
            communities={communities}
            massId={mass.id}
            initial={{
              communityId: mass.community.active ? mass.community.id : '',
              date: mass.date,
              time: mass.time,
              title: mass.title ?? '',
              type: mass.type,
              allVested: mass.allVested,
              notes: mass.notes ?? '',
            }}
            minDate={mass.date < today ? undefined : today}
          />

          <section className="flex flex-col gap-2">
            <h2 className={sectionTitleClassName}>SITUAÇÃO</h2>
            <MassStatus
              massId={mass.id}
              parishId={mass.parishId}
              month={month}
              label={`missa de ${formatDate(mass.date)} às ${formatTime(mass.time)}`}
              canceled={mass.canceled}
              canDelete={!mass.recurrenceId && !mass.hasRoster}
            />
            {mass.hasRoster && (
              <p className="text-xs leading-relaxed text-muted">Esta missa tem escala, por isso não pode ser excluída.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
