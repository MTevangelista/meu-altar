import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader } from '@/components/ui';
import { getReceivedInvitations } from '@/lib/data/invitation';
import { getSession } from '@/lib/data/session';
import { ReceivedInvitations } from './received-invitations';

export const metadata: Metadata = { title: 'Fui convidado' };

export default function ReceivedInvitationsPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Received />
      </Suspense>
    </main>
  );
}

async function Received() {
  const [session, invitations] = await Promise.all([getSession(), getReceivedInvitations()]);

  return (
    <>
      <ScreenHeader title="Fui convidado" subtitle={`Convites para ${session.email}`} />
      {invitations.length > 0 ? (
        <ReceivedInvitations invitations={invitations} />
      ) : (
        <section className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
          <p className="font-semibold">Nenhum convite para este e-mail ainda.</p>
          <p className="text-muted">
            Peça a quem administra ou coordena a sua paróquia para convidar <strong className="text-ink">{session.email}</strong>.
            O convite aparece aqui.
          </p>
          <p className="text-muted">
            Se o convite foi para outro e-mail, saia e entre com a conta dele. Convites valem por 7 dias: se o seu
            venceu, peça para enviarem de novo.
          </p>
        </section>
      )}
    </>
  );
}
