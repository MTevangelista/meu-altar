import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getAltarServerProfile } from '@/lib/data/altar-server';
import { EditForm } from './edit-form';

export const metadata: Metadata = { title: 'Editar cadastro' };

export default function EditAltarServerPage({ params }: PageProps<'/altar-servers/[id]/edit'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <EditAltarServer params={params} />
      </Suspense>
    </main>
  );
}

async function EditAltarServer({ params }: Pick<PageProps<'/altar-servers/[id]/edit'>, 'params'>) {
  const { id } = await params;
  const server = await getAltarServerProfile(id);
  const canEdit = server.canManage || (server.isFamily && server.active);

  return (
    <>
      <ScreenHeader title="Editar cadastro" subtitle={server.displayName} backHref={`/altar-servers/${server.id}`} />
      {canEdit ? (
        <EditForm key={server.version} server={server} />
      ) : (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          {server.active
            ? 'Só a coordenação e a liderança da comunidade de origem alteram este cadastro.'
            : 'Este cadastro está desativado. Fale com a coordenação.'}
        </p>
      )}
    </>
  );
}
