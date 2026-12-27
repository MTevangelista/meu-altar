import Link from 'next/link';
import { Suspense } from 'react';
import { signOut } from '@/app/login/actions';
import { primaryButtonClassName, secondaryButtonClassName, SuccessAlert } from '@/components/ui';
import { getSession, type ParishlessMinistry } from '@/lib/data/session';
import { MEMBERSHIP_ROLE_LABELS, MINISTRY_LABELS } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { cancelJoinRequest, cancelNewParishRequest } from './parishes/actions';
import { CancelRequestButton } from './parishes/cancel-request-button';

export default function HomePage({ searchParams }: PageProps<'/'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<'/'>, 'searchParams'>) {
  const [session, query] = await Promise.all([getSession(), searchParams]);
  const firstName = session.name.split(' ')[0] || session.email;
  const hasNothing =
    !session.isMaster &&
    session.memberships.length === 0 &&
    session.altarServers.length === 0 &&
    session.parishless.length === 0;
  const isCoordinator = session.memberships.some((membership) => membership.role === 'COORDINATOR');
  const canInvite =
    session.isMaster || session.memberships.some((membership) => membership.role !== 'PARISH_ADMIN');

  let pendingApprovals = 0;
  if (isCoordinator) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.rpc('pending_join_requests');
    pendingApprovals = data?.length ?? 0;
  }

  const parishes = [...new Map(session.memberships.map((membership) => [membership.parish.id, membership.parish])).values()];
  const shortcuts = [
    ...(session.isMaster ? [{ href: '/master', title: 'Administração', description: 'Paróquias, pedidos e dioceses' }] : []),
    ...parishes.map((parish) => ({
      href: `/parishes/${parish.id}`,
      title: parishes.length === 1 ? 'Paróquia' : parish.name,
      description: parishes.length === 1 ? `${parish.name} · código e comunidades` : 'Código e comunidades',
    })),
    ...(isCoordinator
      ? [
          {
            href: '/approvals',
            title: pendingApprovals > 0 ? `Aprovações (${pendingApprovals})` : 'Aprovações',
            description: pendingApprovals > 0 ? 'Pedidos aguardando você' : 'Pedidos de entrada',
          },
        ]
      : []),
    ...(canInvite ? [{ href: '/invitations', title: 'Convites', description: 'Convidar servidores e equipe' }] : []),
    ...(session.memberships.length > 0
      ? [{ href: '/altar-servers', title: 'Servidores', description: 'Cadastros e quem aguarda habilidades' }]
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
          <h1 className="text-[22px] font-bold">Olá, {firstName}</h1>
        </div>
        <form action={signOut}>
          <button type="submit" className="h-10 rounded-[10px] border border-line bg-white px-3 text-sm font-semibold">
            Sair
          </button>
        </form>
      </header>

      {hasNothing && (
        <section className="rounded-[14px] border border-line bg-white p-4 text-sm leading-relaxed">
          <p className="font-semibold">Sua conta ainda não está ligada a nenhuma paróquia.</p>
          <p className="mt-1 text-muted">
            Peça um convite à coordenação ou à liderança da sua pastoral. Quando aceitar o convite, ele aparece aqui.
          </p>
        </section>
      )}

      {query.joinRequested === '1' && (
        <SuccessAlert>Pedido enviado! Avisaremos aqui quando a coordenação da paróquia responder.</SuccessAlert>
      )}

      {session.parishless.map((item) => (
        <ParishlessCard key={item.ministry} item={item} />
      ))}

      {shortcuts.length > 0 && (
        <nav className="grid grid-cols-2 gap-3">
          {shortcuts.map((shortcut) => (
            <Link
              key={shortcut.href}
              href={shortcut.href}
              className="flex flex-col gap-1 rounded-[14px] border border-line bg-white p-4"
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
              <li key={server.id} className="flex items-center justify-between border-b border-line-soft py-3 last:border-b-0">
                <strong className="text-sm">{server.display_name}</strong>
                <span className="text-xs text-muted">{server.isSelf ? MINISTRY_LABELS[server.ministry] : 'dependente'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// Próximo passo de quem coordena uma pastoral sem paróquia (RF-20, RF-22, RF-26).
function ParishlessCard({ item }: { item: ParishlessMinistry }) {
  const ministry = MINISTRY_LABELS[item.ministry];
  const requestStatus = item.new_parish_request_status;

  if (item.join_request_id) {
    return (
      <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-white p-4 text-sm leading-relaxed">
        <span className="text-[11px] font-bold tracking-[0.05em] text-warning">AGUARDANDO APROVAÇÃO</span>
        <p>
          Seu pedido para coordenar <strong>{ministry}</strong> na <strong>{item.join_parish_name}</strong> (
          {item.join_parish_code}) está com a coordenação da paróquia.
        </p>
        <CancelRequestButton
          cancel={cancelJoinRequest.bind(null, item.join_request_id)}
          confirmText="Cancelar o pedido de entrada?"
        />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-4 text-sm leading-relaxed">
      <div>
        <p className="font-semibold">Você coordena {ministry}, mas ainda não tem paróquia.</p>
        <p className="mt-1 text-muted">
          {item.can_create
            ? requestStatus === 'APPROVED'
              ? `O Master autorizou o cadastro de ${item.new_parish_request_name}. Cadastre a paróquia ou entre numa que já existe.`
              : 'Cadastre a sua paróquia ou, se ela já está no Meu Altar, peça entrada com o código.'
            : 'Peça entrada numa paróquia com o código. Para cadastrar uma paróquia nova, o Master precisa autorizar.'}
        </p>
      </div>
      {!item.can_create && requestStatus === 'PENDING' && item.new_parish_request_id && (
        <div className="flex flex-col gap-2 rounded-[10px] bg-warning-soft px-3 py-2.5 text-warning">
          <span>Pedido de nova paróquia ({item.new_parish_request_name}) aguardando o Master.</span>
          <CancelRequestButton
            cancel={cancelNewParishRequest.bind(null, item.new_parish_request_id)}
            confirmText="Cancelar o pedido ao Master?"
          />
        </div>
      )}
      {!item.can_create && requestStatus === 'REJECTED' && (
        <p className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-danger">
          O Master recusou o pedido de {item.new_parish_request_name}.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {item.can_create ? (
          <Link href={`/parishes/new?ministry=${item.ministry}`} className={`${primaryButtonClassName} h-11 text-[13px]`}>
            Cadastrar paróquia
          </Link>
        ) : (
          requestStatus !== 'PENDING' && (
            <Link href="/parishes/request" className={`${secondaryButtonClassName} h-11 text-[13px]`}>
              Pedir autorização
            </Link>
          )
        )}
        <Link
          href="/parishes/join"
          className={`${item.can_create ? secondaryButtonClassName : primaryButtonClassName} h-11 text-[13px]`}
        >
          Entrar com o código
        </Link>
      </div>
    </section>
  );
}
