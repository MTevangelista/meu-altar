import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { RequestForm } from './request-form';

export const metadata: Metadata = { title: 'Pedir autorização' };

export default function NewParishRequestPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <NewParishRequest />
      </Suspense>
    </main>
  );
}

async function NewParishRequest() {
  const session = await getSession();
  // Só quem saiu de uma paróquia e ainda não pode cadastrar nem tem pedido aguardando (RF-26).
  const ministries = session.parishless
    .filter((item) => !item.can_create && item.new_parish_request_status !== 'PENDING')
    .map((item) => item.ministry);

  return (
    <>
      <ScreenHeader
        title="Pedir autorização"
        subtitle="Para cadastrar uma paróquia nova depois de sair de outra, o Master precisa autorizar."
      />
      {ministries.length > 0 ? (
        <RequestForm ministries={ministries} />
      ) : (
        <section className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Não há pedido a fazer agora. Se você já tem autorização ou um pedido aguardando, acompanhe na tela inicial.
        </section>
      )}
    </>
  );
}
