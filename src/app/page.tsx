import { Suspense } from 'react';
import { signOut } from '@/app/login/actions';
import { getSession } from '@/lib/data/session';
import { MEMBERSHIP_ROLE_LABELS, MINISTRY_LABELS } from '@/lib/labels';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  const session = await getSession();
  const firstName = session.name.split(' ')[0] || session.email;
  const hasNothing = !session.isMaster && session.memberships.length === 0 && session.altarServers.length === 0;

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
