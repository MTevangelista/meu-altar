import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getMassParishes } from '@/lib/data/mass';
import { getSession } from '@/lib/data/session';
import { todayInBrazil } from '@/lib/mass';
import { communityChoices, preselected } from '../community-choices';
import { MassForm } from '../mass-form';

export const metadata: Metadata = { title: 'Nova missa' };

export default function NewMassPage({ searchParams }: PageProps<'/masses/new'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <NewMass searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewMass({ searchParams }: Pick<PageProps<'/masses/new'>, 'searchParams'>) {
  const [query, session] = await Promise.all([searchParams, getSession()]);
  const communities = communityChoices(await getMassParishes(session));

  return (
    <>
      <ScreenHeader
        title="Nova missa"
        subtitle="Uma missa só para todas as pastorais"
        backHref={typeof query.parish === 'string' ? `/masses?parish=${query.parish}` : '/masses'}
      />
      {communities.length > 0 ? (
        <MassForm
          // A chave limpa o rascunho quando outra conta entra no mesmo navegador.
          key={session.id}
          communities={communities}
          massId={null}
          initial={{
            communityId: preselected(communities, query.parish, query.community),
            date: '',
            time: '',
            title: '',
            type: null,
            allVested: false,
            notes: '',
          }}
          minDate={todayInBrazil()}
        />
      ) : (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança de comunidade cadastram missas.
        </p>
      )}
    </>
  );
}
