import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getRegistrationScopes } from '@/lib/data/altar-server';
import { getSession } from '@/lib/data/session';
import { NewServerForm } from './new-server-form';

export const metadata: Metadata = { title: 'Cadastrar servidor' };

export default function NewAltarServerPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <NewAltarServer />
      </Suspense>
    </main>
  );
}

async function NewAltarServer() {
  const session = await getSession();
  const scopes = await getRegistrationScopes(session);

  return (
    <>
      <ScreenHeader title="Cadastrar servidor" subtitle="Sem convite: a equipe preenche os dados" backHref="/altar-servers" />
      {scopes.length > 0 ? (
        // A chave limpa o rascunho quando outra conta entra no mesmo navegador.
        <NewServerForm key={session.id} scopes={scopes} />
      ) : (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Só o Admin, a coordenação e a liderança de comunidade cadastram servidores.
        </p>
      )}
    </>
  );
}
