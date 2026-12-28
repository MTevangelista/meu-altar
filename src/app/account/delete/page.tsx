import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DeleteAccountForm } from './delete-account-form';

export const metadata: Metadata = { title: 'Apagar minha conta' };

export default function DeleteAccountPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <DeleteAccount />
      </Suspense>
    </main>
  );
}

type Impact = { parish_id: string; parish_name: string; impact: 'DELETES_PARISH' | 'NEEDS_ADMIN' };

async function DeleteAccount() {
  const session = await getSession();
  const header = <ScreenHeader title="Apagar minha conta" subtitle={session.email} />;
  if (session.isMaster) {
    return (
      <>
        {header}
        <p className={`${cardClassName} text-sm text-muted`}>A conta Master não é apagada pelo app.</p>
      </>
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('account_deletion_impact');
  // Sem essa resposta não dá para avisar o que será apagado.
  if (error) throw new Error(`Não foi possível conferir a conta: ${error.message}`);
  const impacts = (data ?? []) as Impact[];
  const blocked = impacts.filter((item) => item.impact === 'NEEDS_ADMIN');
  const deleted = impacts.filter((item) => item.impact === 'DELETES_PARISH');

  return (
    <>
      {header}

      <section className="flex flex-col gap-2">
        <h2 className={sectionTitleClassName}>O QUE É APAGADO</h2>
        <p className={`${cardClassName} text-sm leading-relaxed`}>
          Seu login, nome, e-mail, telefone e data de nascimento da conta, seus vínculos com as paróquias e os convites que
          você enviou ou recebeu.
        </p>
      </section>

      {session.altarServers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={sectionTitleClassName}>O QUE CONTINUA NA PARÓQUIA</h2>
          <div className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
            <p>
              O cadastro de <strong>{session.altarServers.map((server) => server.display_name).join(', ')}</strong> não é
              apagado. Você só deixa de ter acesso a ele.
            </p>
            {session.altarServers.some((server) => !server.isSelf) && (
              <p className="text-muted">Seu nome e telefone continuam na ficha, como contato do responsável.</p>
            )}
            <p className="text-muted">Para desativar o cadastro ou apagar esses dados, fale com a coordenação.</p>
          </div>
        </section>
      )}

      {deleted.length > 0 && (
        <p role="status" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm leading-relaxed text-danger">
          Você é a última pessoa de <strong>{deleted.map((item) => item.parish_name).join(', ')}</strong>. A paróquia será
          apagada junto, com comunidades, cadastros e escalas.
        </p>
      )}

      {blocked.length > 0 ? (
        <div className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
          <p>
            Você é o único Admin de <strong>{blocked.map((item) => item.parish_name).join(', ')}</strong>, e a paróquia precisa
            de um. Convide outro Admin e volte aqui depois que o convite for aceito.
          </p>
          <Link href="/invitations" className="self-start font-semibold text-accent hover:underline">
            Ir para convites →
          </Link>
        </div>
      ) : (
        <DeleteAccountForm parishIdsToDelete={deleted.map((item) => item.parish_id)} />
      )}
    </>
  );
}
