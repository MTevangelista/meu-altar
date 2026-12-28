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
type LinkedServer = {
  altar_server_id: string;
  display_name: string;
  is_self: boolean;
  active: boolean;
  keeps_access: boolean;
};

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
  const [impactResult, serversResult] = await Promise.all([
    supabase.rpc('account_deletion_impact'),
    supabase.rpc('account_deletion_altar_servers'),
  ]);
  // Sem essas respostas não dá para avisar o que será apagado ou desativado.
  const error = impactResult.error ?? serversResult.error;
  if (error) throw new Error(`Não foi possível conferir a conta: ${error.message}`);
  const impacts = (impactResult.data ?? []) as Impact[];
  const servers = (serversResult.data ?? []) as LinkedServer[];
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

      <LinkedServers servers={servers} />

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

// Os cadastros de servidor nunca são apagados aqui: sem outra conta com acesso, ficam desativados.
function LinkedServers({ servers }: { servers: LinkedServer[] }) {
  if (servers.length === 0) return null;
  const names = (list: LinkedServer[]) => list.map((server) => server.display_name).join(', ');
  const deactivated = servers.filter((server) => server.active && !server.keeps_access);
  const kept = servers.filter((server) => server.active && server.keeps_access);
  const inactive = servers.filter((server) => !server.active);

  return (
    <section className="flex flex-col gap-2">
      <h2 className={sectionTitleClassName}>O QUE CONTINUA NA PARÓQUIA</h2>
      <div className={`${cardClassName} flex flex-col gap-3 text-sm leading-relaxed`}>
        <p>Nada é apagado dos cadastros de servidor. Você deixa de ter acesso a eles.</p>
        {deactivated.length > 0 && (
          <p>
            {deactivated.length === 1 ? 'Será desativado' : 'Serão desativados'}: <strong>{names(deactivated)}</strong>.{' '}
            {deactivated.length === 1 ? 'Sai' : 'Saem'} da lista de ativos e das próximas escalas. A coordenação pode reativar.
          </p>
        )}
        {kept.length > 0 && (
          <p>
            {kept.length === 1 ? 'Continua ativo' : 'Continuam ativos'}: <strong>{names(kept)}</strong>, porque outro
            responsável com conta cuida do cadastro.
          </p>
        )}
        {inactive.length > 0 && (
          <p>
            {inactive.length === 1 ? 'Já está desativado' : 'Já estão desativados'}: <strong>{names(inactive)}</strong>.
          </p>
        )}
        {servers.some((server) => !server.is_self) && (
          <p className="text-muted">Seu nome e telefone continuam na ficha, como contato do responsável.</p>
        )}
      </div>
    </section>
  );
}
