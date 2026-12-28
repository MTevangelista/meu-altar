import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName } from '@/components/ui';
import { getSession, type Session } from '@/lib/data/session';
import { ageOn, initials } from '@/lib/format';
import { ALTAR_SERVER_ROLE_LABELS, MINISTRY_LABELS, type AltarServerRole, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Servidores' };

export default function AltarServersPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <AltarServers />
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
    <li className="flex items-center gap-3 border-b border-line-soft py-3 last:border-b-0">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
        {initials(server.display_name)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <strong className="truncate text-sm">
          {server.display_name} <span className="font-normal text-muted">({server.community.abbreviation})</span>
        </strong>
        <span className="text-xs text-muted">
          {[server.role && ALTAR_SERVER_ROLE_LABELS[server.role], `${age} anos`].filter(Boolean).join(' · ')}
        </span>
      </div>
    </li>
  );
}

async function AltarServers() {
  const session = await getSession();
  const teamParishIds = [...new Set(session.memberships.map((membership) => membership.parish.id))];

  let servers: AltarServerRow[] = [];
  if (teamParishIds.length > 0) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('altar_server')
      .select(
        'id, parish_id, ministry, display_name, birth_date, role, skills_set_at, community:home_community_id (name, abbreviation, is_main_church)',
      )
      .in('parish_id', teamParishIds)
      .eq('active', true)
      .order('display_name');
    servers = ((data ?? []) as unknown as AltarServerRow[]).filter((server) => isTeamFor(session, server));
  }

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

      {servers.length === 0 ? (
        <section className={`${cardClassName} flex flex-col gap-2 text-sm leading-relaxed`}>
          <p className="font-semibold">Nenhum servidor cadastrado ainda.</p>
          <p className="text-muted">Envie convites: o servidor (ou o responsável) preenche o cadastro pelo link.</p>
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
    </>
  );
}
