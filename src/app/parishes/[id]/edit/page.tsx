import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ParishForm } from '../../parish-form';

export const metadata: Metadata = { title: 'Editar paróquia' };

export default function EditParishPage({ params }: PageProps<'/parishes/[id]/edit'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <EditParish params={params} />
      </Suspense>
    </main>
  );
}

type ParishRow = {
  name: string;
  state: string;
  city: string;
  city_ibge_code: number | null;
  neighborhood: string | null;
  deanery: string | null;
  diocese: { id: string; name: string; reviewed: boolean } | null;
};

async function EditParish({ params }: Pick<PageProps<'/parishes/[id]/edit'>, 'params'>) {
  const [{ id }, session] = await Promise.all([params, getSession()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from('parish')
    .select('name, state, city, city_ibge_code, neighborhood, deanery, diocese:diocese_id (id, name, reviewed)')
    .eq('id', id)
    .maybeSingle();
  const parish = data as unknown as ParishRow | null;
  if (!parish) notFound();

  const canEdit =
    session.isMaster ||
    session.memberships.some((membership) => membership.parish.id === id && membership.role === 'COORDINATOR');

  return (
    <>
      <ScreenHeader title="Editar paróquia" backHref={`/parishes/${id}`} />
      {canEdit ? (
        <ParishForm
          mode="edit"
          parishId={id}
          initial={{
            name: parish.name,
            location: { state: parish.state, city: parish.city, cityCode: parish.city_ibge_code },
            neighborhood: parish.neighborhood ?? '',
            diocese: parish.diocese
              ? { id: parish.diocese.id, name: parish.diocese.name, manual: false }
              : { id: null, name: '', manual: false },
            deanery: parish.deanery ?? '',
          }}
        />
      ) : (
        <section className={`${cardClassName} text-sm text-muted`}>Só a coordenação da paróquia edita os dados dela.</section>
      )}
    </>
  );
}
