import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { ParishForm } from '../parish-form';

export const metadata: Metadata = { title: 'Cadastrar paróquia' };

export default function NewParishPage({ searchParams }: PageProps<'/parishes/new'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <NewParish searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewParish({ searchParams }: Pick<PageProps<'/parishes/new'>, 'searchParams'>) {
  const [session, query] = await Promise.all([getSession(), searchParams]);
  const allowed = session.parishless.filter((item) => item.can_create).map((item) => item.ministry);
  const requested = typeof query.ministry === 'string' ? (query.ministry as Ministry) : null;
  const ministry = requested && allowed.includes(requested) ? requested : allowed.length === 1 ? allowed[0] : null;

  // Mais de uma pastoral liberada: escolhe primeiro por qual delas cadastrar.
  if (!ministry && allowed.length > 1) {
    return (
      <>
        <ScreenHeader title="Cadastrar paróquia" subtitle="Por qual pastoral você vai cadastrar?" />
        <ul className="flex flex-col gap-2">
          {allowed.map((item) => (
            <li key={item}>
              <Link href={`/parishes/new?ministry=${item}`} className={`${cardClassName} block font-semibold`}>
                {MINISTRY_LABELS[item]}
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  if (!ministry && !session.isMaster) {
    return (
      <>
        <ScreenHeader title="Cadastrar paróquia" />
        <section className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só coordenadores convidados pelo Master cadastram paróquias. Se você saiu de uma paróquia, peça autorização ao
          Master na tela inicial.
        </section>
      </>
    );
  }

  return (
    <>
      <ScreenHeader title="Cadastrar paróquia" backHref={session.isMaster && !ministry ? '/master' : '/'} />
      <ParishForm mode="create" ministry={ministry} />
    </>
  );
}
