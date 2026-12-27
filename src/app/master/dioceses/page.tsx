import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DioceseReview, type DioceseRow } from './diocese-review';

export const metadata: Metadata = { title: 'Dioceses digitadas' };

export default function DiocesesPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Dioceses />
      </Suspense>
    </main>
  );
}

type UnreviewedRow = DioceseRow & { creator: { name: string } | null; parishes: { name: string }[] };

// Dioceses digitadas à mão no cadastro de paróquias (RF-43): o Master confirma o nome
// ou junta com uma diocese que já está na lista.
async function Dioceses() {
  const session = await getSession();
  if (!session.isMaster) {
    return <section className={`${cardClassName} text-sm text-muted`}>Esta área é só do Master.</section>;
  }

  const supabase = await createServerSupabaseClient();
  const [unreviewedResult, reviewedResult] = await Promise.all([
    supabase
      .from('diocese')
      .select('id, name, state, creator:created_by (name), parishes:parish (name)')
      .eq('reviewed', false)
      .order('created_at'),
    supabase.from('diocese').select('id, name, state').eq('reviewed', true).order('name'),
  ]);
  const unreviewed = (unreviewedResult.data ?? []) as unknown as UnreviewedRow[];
  const reviewed = (reviewedResult.data ?? []) as DioceseRow[];

  return (
    <>
      <ScreenHeader title="Dioceses digitadas" subtitle="Confira o nome ou junte com uma da lista." backHref="/master" />
      {unreviewed.length === 0 && (
        <section className={`${cardClassName} text-sm text-muted`}>Nenhuma diocese para revisar.</section>
      )}
      {unreviewed.map((diocese) => (
        <DioceseReview
          key={diocese.id}
          diocese={diocese}
          details={[
            diocese.creator?.name && `digitada por ${diocese.creator.name}`,
            diocese.parishes.length > 0 && diocese.parishes.map((parish) => parish.name).join(', '),
          ]
            .filter(Boolean)
            .join(' · ')}
          reviewed={reviewed}
        />
      ))}
    </>
  );
}
