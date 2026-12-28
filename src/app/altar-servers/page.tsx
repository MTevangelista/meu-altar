import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, secondaryButtonClassName, sectionTitleClassName } from '@/components/ui';
import { getRegistrationScopes } from '@/lib/data/altar-server';
import { getSession, type Session } from '@/lib/data/session';
import { ageOn, initials } from '@/lib/format';
import { ALTAR_SERVER_ROLE_LABELS, MINISTRY_LABELS, type AltarServerRole, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Servidores' };

export default function AltarServersPage({ searchParams }: PageProps<'/altar-servers'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <AltarServers searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type AltarServerRow = {
  id: string;
  parish_id: string;
  ministry: Ministry;
  display_name: string;
  birth_date: string;
  role: AltarServerRole | null;
  skills_set_at: string | null;
  active: boolean;
  community: { name: string; abbreviation: string; is_main_church: boolean };
};

// A equipe vê os servidores da pastoral na paróquia inteira (Admin vê todas as pastorais).
function isTeamFor(session: Session, server: AltarServerRow): boolean {
  return session.memberships.some(
    (membership) =>
      membership.parish.id === server.parish_id &&
      (membership.role === 'PARISH_ADMIN' || membership.ministry === server.ministry),
  );
}

function ServerRow({ server }: { server: AltarServerRow }) {
  const age = ageOn(server.birth_date);
  return (
    <li className="group border-b border-line-soft last:border-b-0">
      <Link href={`/altar-servers/${server.id}`} className="-mx-3.5 flex items-center gap-3 px-3.5 py-3 group-first:rounded-t-[11px] group-last:rounded-b-[11px] hover:bg-line-soft">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
          {initials(server.display_name)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <strong className="truncate text-sm">
            {server.display_name} <span className="font-normal text-muted">({server.community.abbreviation})</span>
          </strong>
          <span className="text-xs text-muted">
            {[server.role && ALTAR_SERVER_ROLE_LABELS[server.role], `${age} anos`].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span aria-hidden="true" className="text-lg text-muted">
          ›
        </span>
      </Link>
    </li>
  );
}

async function AltarServers({ searchParams }: Pick<PageProps<'/altar-servers'>, 'searchParams'>) {
  const [{ status }, session] = await Promise.all([searchParams, getSession()]);
  const teamParishIds = [...new Set(session.memberships.map((membership) => membership.parish.id))];

  let allServers: AltarServerRow[] = [];
  if (teamParishIds.length > 0) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('altar_server')
      .select(
        'id, parish_id, ministry, display_name, birth_date, role, skills_set_at, active, community:home_community_id (name, abbreviation, is_main_church)',
      )
      .in('parish_id', teamParishIds)
      .order('display_name');
    allServers = ((data ?? []) as unknown as AltarServerRow[]).filter((server) => isTeamFor(session, server));
  }

  const inactive = allServers.filter((server) => !server.active);
  if (status === 'inactive') return <InactiveServers servers={inactive} />;
  const servers = allServers.filter((server) => server.active);
  const canRegister = (await getRegistrationScopes(session)).length > 0;

  const ministries = [...new Set(servers.map((server) => server.ministry))];
  const waiting = servers.filter((server) => !server.skills_set_at);
  const byCommunity = new Map<string, AltarServerRow[]>();
  for (const server of servers) {
    const key = `${server.community.is_main_church ? 0 : 1}${server.community.name} (${server.community.abbreviation})`;
    byCommunity.set(key, [...(byCommunity.get(key) ?? []), server]);
  }

  return (
    <>
      <ScreenHeader
        title="Servidores"
        subtitle={[ministries.length === 1 && MINISTRY_LABELS[ministries[0]], `${servers.length} ${servers.length === 1 ? 'ativo' : 'ativos'}`]
          .filter(Boolean)
          .join(' · ')}
      />

      {canRegister && (
        <Link href="/altar-servers/new" className={secondaryButtonClassName}>
          Cadastrar servidor
        </Link>
      )}

      {servers.length === 0 ? (
        <section className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
          <p className="font-semibold">{inactive.length > 0 ? 'Nenhum servidor ativo.' : 'Nenhum servidor cadastrado ainda.'}</p>
          <p className="text-muted">
            Envie convites: o servidor (ou o responsável) preenche o cadastro pelo link.
            {canRegister && ' Maiores de 18 anos você também pode cadastrar direto.'}
          </p>
          <Link href="/invitations" className="mt-1 self-start font-semibold text-accent hover:underline">
            Ir para convites →
          </Link>
        </section>
      ) : (
        <>
          {waiting.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className={sectionTitleClassName}>AGUARDANDO HABILIDADES · {waiting.length}</h2>
              <p className="text-xs leading-relaxed text-muted">
                Cadastros novos. Defina as habilidades para eles aparecerem como candidatos na montagem da escala.
              </p>
              <ul className="rounded-xl border border-warning/30 bg-warning-soft/40 px-3.5">
                {waiting.map((server) => (
                  <ServerRow key={server.id} server={server} />
                ))}
              </ul>
            </section>
          )}

          {[...byCommunity.entries()]
            .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
            .map(([key, communityServers]) => (
              <section key={key} className="flex flex-col gap-2">
                <h2 className={sectionTitleClassName}>
                  {key.slice(1).toUpperCase()} · {communityServers.length}
                </h2>
                <ul className="rounded-xl border border-line bg-white px-3.5">
                  {communityServers.map((server) => (
                    <ServerRow key={server.id} server={server} />
                  ))}
                </ul>
              </section>
            ))}
        </>
      )}

      {inactive.length > 0 && (
        <Link href="/altar-servers?status=inactive" className="self-center text-[13px] font-semibold text-accent hover:underline">
          Ver desativados ({inactive.length})
        </Link>
      )}
    </>
  );
}

// Desativados continuam com o cadastro e o histórico; a reativação é pela ficha (RF-63).
function InactiveServers({ servers }: { servers: AltarServerRow[] }) {
  return (
    <>
      <ScreenHeader title="Desativados" subtitle="Toque em um servidor para reativar" backHref="/altar-servers" />
      {servers.length === 0 ? (
        <p className={`${cardClassName} text-sm text-muted`}>Nenhum servidor desativado.</p>
      ) : (
        <ul className="rounded-xl border border-line bg-white px-3.5">
          {servers.map((server) => (
            <ServerRow key={server.id} server={server} />
          ))}
        </ul>
      )}
    </>
  );
}
