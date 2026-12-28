import Link from 'next/link';
import { Suspense } from 'react';
import { signOut } from '@/app/login/actions';
import { ReceivedInvitations } from '@/app/invitations/received/received-invitations';
import { AllVestedBadge, CanceledBadge } from '@/components/mass-badges';
import { cardClassName } from '@/components/ui';
import { getReceivedInvitations, type ReceivedInvitation } from '@/lib/data/invitation';
import { getUpcomingMasses } from '@/lib/data/roster';
import { getSession, type Session } from '@/lib/data/session';
import { GREETING_ROLE_LABELS, MEMBERSHIP_ROLE_LABELS, MINISTRY_LABELS } from '@/lib/labels';
import { formatDayHeading, formatTime } from '@/lib/mass';
import { scheduleHref } from '@/lib/roster';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

// Conta sem nome (ex.: criada pelo painel do Supabase): cumprimenta pelo papel, nunca pelo e-mail.
function greetingRole(session: Session, invitations: ReceivedInvitation[]): string | null {
  for (const role of ['PARISH_ADMIN', 'COORDINATOR', 'COMMUNITY_LEADER'] as const) {
    if (session.memberships.some((membership) => membership.role === role)) return GREETING_ROLE_LABELS[role];
  }
  if (session.altarServers.some((server) => server.isSelf)) return GREETING_ROLE_LABELS.ALTAR_SERVER;
  if (session.altarServers.length > 0) return 'Responsável';
  return invitations.length > 0 ? GREETING_ROLE_LABELS[invitations[0].role] : null;
}

async function Dashboard() {
  const [session, invitations] = await Promise.all([getSession(), getReceivedInvitations()]);
  const greetingName = session.name.trim().split(/\s+/)[0] || greetingRole(session, invitations);
  const isFirstAccess = !session.isMaster && session.memberships.length === 0 && session.altarServers.length === 0;

  const parishes = [...new Map(session.memberships.map((membership) => [membership.parish.id, membership.parish])).values()];
  const shortcuts = [
    ...(session.isMaster ? [{ href: '/master', title: 'Suporte', description: 'Paróquias que usam o app' }] : []),
    ...(session.memberships.length > 0 || session.altarServers.length > 0
      ? [{ href: '/schedule', title: 'Escala', description: 'Quem serve em cada missa do mês' }]
      : []),
    ...parishes.map((parish) => ({
      href: `/parishes/${parish.id}`,
      title: parishes.length === 1 ? 'Paróquia' : parish.name,
      description: parishes.length === 1 ? `${parish.name} · comunidades e equipe` : 'Comunidades e equipe',
    })),
    ...(session.memberships.length > 0
      ? [
          { href: '/invitations', title: 'Convites', description: 'Convidar servidores e equipe' },
          { href: '/altar-servers', title: 'Servidores', description: 'Cadastros e quem aguarda habilidades' },
          { href: '/masses', title: 'Missas', description: 'Calendário do mês e recorrentes' },
        ]
      : []),
  ];

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          {session.isMaster && (
            <span className="self-start rounded-md bg-ink px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-white">
              MASTER
            </span>
          )}
          <h1 className="text-[22px] font-bold">{greetingName ? `Olá, ${greetingName}` : 'Olá!'}</h1>
        </div>
        <form action={signOut}>
          <button type="submit" className="h-10 rounded-[10px] border border-line bg-white px-3 text-sm font-semibold hover:bg-line-soft">
            Sair
          </button>
        </form>
      </header>

      <ReceivedInvitations invitations={invitations} />

      {isFirstAccess && <FirstAccess hasInvitations={invitations.length > 0} />}

      {session.altarServers.length > 0 && <UpcomingMasses servers={session.altarServers} />}

      {shortcuts.length > 0 && (
        <nav className="grid grid-cols-2 gap-3">
          {shortcuts.map((shortcut) => (
            <Link
              key={shortcut.href}
              href={shortcut.href}
              className="flex flex-col gap-1 rounded-[14px] border border-line bg-white p-4 hover:border-accent/40 hover:bg-line-soft"
            >
              <strong className="text-[15px]">{shortcut.title}</strong>
              <span className="text-xs leading-snug text-muted">{shortcut.description}</span>
            </Link>
          ))}
        </nav>
      )}

      {session.memberships.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-bold tracking-[0.04em] text-muted">MEUS VÍNCULOS</h2>
          <ul className="rounded-xl border border-line bg-white px-3.5">
            {session.memberships.map((membership) => (
              <li key={membership.id} className="flex flex-col gap-0.5 border-b border-line-soft py-3 last:border-b-0">
                <strong className="text-sm">
                  {MEMBERSHIP_ROLE_LABELS[membership.role]}
                  {membership.ministry && ` · ${MINISTRY_LABELS[membership.ministry]}`}
                </strong>
                <span className="text-xs text-muted">
                  {membership.parish.name}
                  {membership.community && ` · ${membership.community.name} (${membership.community.abbreviation})`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {session.altarServers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-bold tracking-[0.04em] text-muted">SERVIDORES</h2>
          <ul className="rounded-xl border border-line bg-white px-3.5">
            {session.altarServers.map((server) => (
              <li key={server.id} className="group border-b border-line-soft last:border-b-0">
                <Link
                  href={`/altar-servers/${server.id}`}
                  className="-mx-3.5 flex items-center justify-between gap-3 px-3.5 py-3 group-first:rounded-t-[11px] group-last:rounded-b-[11px] hover:bg-line-soft"
                >
                  <strong className="text-sm">{server.display_name}</strong>
                  <span className="flex items-center gap-2 text-xs text-muted">
                    {server.isSelf ? MINISTRY_LABELS[server.ministry] : 'dependente'}
                    <span aria-hidden="true" className="text-lg">
                      ›
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!isFirstAccess && (
        <Link href="/parishes/new" className="self-center text-[13px] font-semibold text-accent hover:underline">
          {parishes.length > 0 ? 'Criar outra paróquia' : 'Criar uma paróquia'}
        </Link>
      )}

      {!session.isMaster && (
        <Link href="/account/delete" className="mt-auto self-center text-xs text-muted hover:text-danger hover:underline">
          Apagar minha conta
        </Link>
      )}
    </>
  );
}

// "Minhas próximas missas" (RF-88): as do próprio servidor ou dos dependentes, só dos meses publicados.
async function UpcomingMasses({ servers }: { servers: Session['altarServers'] }) {
  const masses = await getUpcomingMasses();
  // Com mais de uma ficha na conta, cada linha diz de quem é.
  const showName = servers.length > 1 || !servers[0].isSelf;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[13px] font-bold tracking-[0.04em] text-muted">
        {servers.every((server) => server.isSelf) ? 'MINHAS PRÓXIMAS MISSAS' : 'PRÓXIMAS MISSAS'}
      </h2>
      {masses.length === 0 ? (
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Nenhuma missa marcada por enquanto. Elas aparecem quando a escala do mês é publicada.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {masses.slice(0, 8).map((mass) => (
            <li
              key={`${mass.massId}-${mass.serverId}`}
              className="overflow-hidden rounded-[14px] border border-line bg-white"
            >
              <Link
                href={scheduleHref({
                  parish: mass.parishId,
                  ministry: mass.ministry,
                  month: mass.date.slice(0, 7),
                  server: mass.serverId,
                })}
                className="flex flex-col gap-1 p-4 pb-3 hover:bg-line-soft"
              >
                <span className={`text-xs font-bold text-muted ${mass.canceled ? 'line-through' : ''}`}>
                  {formatDayHeading(mass.date)} · {formatTime(mass.time)} · {mass.communityAbbreviation}
                </span>
                <strong className={`text-sm ${mass.canceled ? 'text-muted line-through' : ''}`}>{mass.title ?? 'Missa'}</strong>
                <span className="text-[13px]">
                  {showName && `${mass.serverName}: `}
                  {mass.skills.length > 0 ? mass.skills.join(' / ') : 'presença — de vestes'}
                </span>
                {(mass.canceled || mass.allVested) && (
                  <span className="flex flex-wrap gap-1.5">{mass.canceled ? <CanceledBadge /> : <AllVestedBadge />}</span>
                )}
              </Link>
              {/* Download de arquivo: link comum, sem a navegação do Next. */}
              <a
                href={`/api/calendar/mass/${mass.massId}?server=${mass.serverId}`}
                download
                className="flex min-h-11 items-center border-t border-line-soft px-4 text-[13px] font-semibold text-accent hover:bg-line-soft"
              >
                Adicionar ao calendário
              </a>
            </li>
          ))}
        </ul>
      )}
      <Link href="/calendar" className="self-start text-[13px] font-semibold text-accent hover:underline">
        Assinar no calendário do celular →
      </Link>
    </section>
  );
}

const FIRST_ACCESS_OPTIONS = [
  {
    href: '/parishes/new',
    title: 'Criar minha paróquia',
    description: 'Você administra: cadastra as comunidades e convida coordenadores, lideranças e servidores.',
  },
  {
    href: '/invitations/received',
    title: 'Fui convidado',
    description: 'A sua paróquia já usa o Meu Altar e você vai entrar na equipe, servir ou cadastrar um filho.',
  },
];

// Primeira entrada (RF-04): o tipo da conta é a escolha entre criar uma paróquia e entrar numa que já existe.
function FirstAccess({ hasInvitations }: { hasInvitations: boolean }) {
  // Com convite na tela, "Fui convidado" seria repetido.
  const options = FIRST_ACCESS_OPTIONS.filter((option) => !hasInvitations || option.href !== '/invitations/received');

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[17px] font-bold">{hasInvitations ? 'Ou comece do zero' : 'Como você vai usar o Meu Altar?'}</h2>
      {options.map((option) => (
        <Link
          key={option.href}
          href={option.href}
          className="flex items-center justify-between gap-3 rounded-[14px] border border-line bg-white p-4 hover:border-accent/40 hover:bg-line-soft"
        >
          <span className="flex flex-col gap-1">
            <strong className="text-[15px]">{option.title}</strong>
            <span className="text-[13px] leading-relaxed text-muted">{option.description}</span>
          </span>
          <span aria-hidden="true" className="text-xl text-accent">
            ›
          </span>
        </Link>
      ))}
    </section>
  );
}
