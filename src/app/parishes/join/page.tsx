import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { JoinForm } from './join-form';

export const metadata: Metadata = { title: 'Entrar numa paróquia' };

export default function JoinParishPage({ searchParams }: PageProps<'/parishes/join'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <JoinParish searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function JoinParish({ searchParams }: Pick<PageProps<'/parishes/join'>, 'searchParams'>) {
  const [session, query] = await Promise.all([getSession(), searchParams]);
  const ministries = session.parishless.filter((item) => !item.join_request_id).map((item) => item.ministry);
  const code = typeof query.code === 'string' ? query.code : '';

  return (
    <>
      <ScreenHeader
        title="Entrar numa paróquia"
        subtitle="Informe o código que a coordenação da paróquia compartilhou (ex.: PAR-7K3QX9)."
      />
      {ministries.length > 0 ? (
        <JoinForm ministries={ministries} initialCode={code} />
      ) : (
        <section className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          {session.parishless.length > 0
            ? 'Você já tem um pedido de entrada aguardando. Acompanhe na tela inicial.'
            : 'Pedir entrada pelo código é para coordenadores sem paróquia. Servidores e lideranças entram por convite da coordenação.'}
        </section>
      )}
    </>
  );
}
