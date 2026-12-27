import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cardClassName, primaryButtonClassName, secondaryButtonClassName, sectionTitleClassName } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { DecisionButtons } from '../approvals/decision-buttons';
import { decideNewParishRequest } from './actions';

export const metadata: Metadata = { title: 'Administração' };

export default function MasterPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <MasterArea />
      </Suspense>
    </main>
  );
}

type Overview = {
  parishes: number;
  altar_servers: number;
  pending_new_parish_requests: number;
  pending_join_requests: number;
  unreviewed_dioceses: number;
};

type NewParishRequestRow = {
  id: string;
  user_id: string;
  ministry: Ministry;
  parish_name: string;
  state: string | null;
  city: string | null;
  message: string | null;
  requester: { name: string; email: string } | null;
};

type PastCoordinationRow = { user_id: string; ministry: Ministry; parish: { name: string } | null };

type ParishRow = { id: string; code: string; name: string; city: string; state: string; community_count: number; ministry_count: number };

type WithoutCoordinatorRow = { parish_id: string; parish_name: string; ministry: Ministry };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

async function MasterArea() {
  const session = await getSession();
  if (!session.isMaster) {
    return (
      <section className={`${cardClassName} text-sm text-muted`}>
        Esta área é só do Master. <Link href="/" className="font-semibold text-accent">Voltar ao início</Link>
      </section>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [overviewResult, requestsResult, parishesResult, withoutResult] = await Promise.all([
    supabase.rpc('master_overview'),
    supabase
      .from('new_parish_request')
      .select('id, user_id, ministry, parish_name, state, city, message, requester:user_id (name, email)')
      .eq('status', 'PENDING')
      .order('created_at'),
    supabase.rpc('master_parishes'),
    supabase.rpc('ministries_without_coordinator'),
  ]);
  const overview = ((overviewResult.data as Overview[] | null) ?? [])[0];
  const requests = (requestsResult.data ?? []) as unknown as NewParishRequestRow[];
  const parishes = (parishesResult.data ?? []) as ParishRow[];
  const withoutCoordinator = (withoutResult.data ?? []) as WithoutCoordinatorRow[];

  // Onde cada pessoa já coordenou, para o Master decidir com contexto.
  let pastCoordination: PastCoordinationRow[] = [];
  if (requests.length > 0) {
    const { data } = await supabase
      .from('membership')
      .select('user_id, ministry, parish:parish_id (name)')
      .in('user_id', requests.map((request) => request.user_id))
      .eq('role', 'COORDINATOR')
      .eq('status', 'ENDED')
      .order('ended_at', { ascending: false });
    pastCoordination = (data ?? []) as unknown as PastCoordinationRow[];
  }

  const pendingCount =
    Number(overview?.pending_new_parish_requests ?? 0) +
    Number(overview?.pending_join_requests ?? 0) +
    Number(overview?.unreviewed_dioceses ?? 0) +
    withoutCoordinator.length;

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="self-start rounded-md bg-ink px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-white">MASTER</span>
          <h1 className="text-[22px] font-bold">Administração</h1>
        </div>
        <Link href="/" className="text-sm font-semibold text-accent">
          Início
        </Link>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-line bg-white px-3 py-2.5">
          <strong className="text-xl">{Number(overview?.parishes ?? 0)}</strong>
          <div className="text-xs text-muted">paróquias</div>
        </div>
        <div className="rounded-xl border border-line bg-white px-3 py-2.5">
          <strong className="text-xl">{Number(overview?.altar_servers ?? 0)}</strong>
          <div className="text-xs text-muted">servidores</div>
        </div>
        <div className={`rounded-xl border px-3 py-2.5 ${pendingCount > 0 ? 'border-[#F0DFAE] bg-warning-soft' : 'border-line bg-white'}`}>
          <strong className={`text-xl ${pendingCount > 0 ? 'text-warning' : ''}`}>{pendingCount}</strong>
          <div className={`text-xs ${pendingCount > 0 ? 'text-warning' : 'text-muted'}`}>pendências</div>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className={sectionTitleClassName}>PENDÊNCIAS</h2>
        {requests.map((request) => {
          const past = pastCoordination.find((row) => row.user_id === request.user_id && row.ministry === request.ministry);
          const name = request.requester?.name || request.requester?.email || 'Alguém';
          return (
            <article key={request.id} className={`${cardClassName} flex flex-col gap-2`}>
              <span className="text-[11px] font-bold tracking-[0.05em] text-accent">NOVA PARÓQUIA</span>
              <strong className="text-sm leading-snug">
                {request.parish_name}
                {request.city && ` · ${request.city}/${request.state}`}
              </strong>
              <span className="text-xs leading-relaxed text-muted">
                Pedida por {name}
                {past?.parish
                  ? `, que já coordenou ${MINISTRY_LABELS[request.ministry]} em ${past.parish.name}.`
                  : ` para ${MINISTRY_LABELS[request.ministry]}.`}
              </span>
              {request.message && <p className="rounded-lg bg-background px-2.5 py-2 text-[13px] leading-relaxed">“{request.message}”</p>}
              <DecisionButtons
                approveLabel="Autorizar"
                rejectConfirm={`Recusar o pedido de ${name}?`}
                decide={decideNewParishRequest.bind(null, request.id)}
              />
            </article>
          );
        })}

        <ul className="rounded-xl border border-line bg-white px-3.5">
          <PendingLink
            href="/approvals"
            title="Pedidos de entrada"
            detail={Number(overview?.pending_join_requests ?? 0) === 0 ? 'nenhum aguardando' : plural(Number(overview?.pending_join_requests), 'aguardando', 'aguardando')}
          />
          <PendingLink
            href="/master/dioceses"
            title="Dioceses digitadas"
            detail={Number(overview?.unreviewed_dioceses ?? 0) === 0 ? 'nenhuma para revisar' : plural(Number(overview?.unreviewed_dioceses), 'para revisar', 'para revisar')}
          />
        </ul>

        {withoutCoordinator.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-[13px] font-semibold">Pastorais sem coordenação</h3>
            <ul className="rounded-xl border border-line bg-white px-3.5">
              {withoutCoordinator.map((row) => (
                <li key={`${row.parish_id}-${row.ministry}`} className="flex items-center justify-between gap-2 border-b border-line-soft py-2.5 last:border-b-0">
                  <span className="flex flex-col gap-0.5">
                    <strong className="text-sm">{MINISTRY_LABELS[row.ministry]}</strong>
                    <span className="text-xs text-muted">{row.parish_name}</span>
                  </span>
                  <Link
                    href={`/invitations?context=parish-${row.parish_id}&ministry=${row.ministry}`}
                    className="shrink-0 text-xs font-semibold text-accent"
                  >
                    Indicar coordenador
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Link href="/invitations" className={`${primaryButtonClassName} h-11 text-[13px]`}>
          Convidar coordenador
        </Link>
        <Link href="/invitations?role=PARISH_ADMIN" className={`${secondaryButtonClassName} h-11 text-[13px]`}>
          Criar Admin
        </Link>
      </div>

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className={sectionTitleClassName}>PARÓQUIAS</h2>
          <Link href="/parishes/new" className="text-[13px] font-semibold text-accent">
            + Cadastrar
          </Link>
        </div>
        {parishes.length === 0 ? (
          <p className={`${cardClassName} text-sm text-muted`}>Nenhuma paróquia ainda. Convide um coordenador para começar.</p>
        ) : (
          <ul className="rounded-xl border border-line bg-white px-3.5">
            {parishes.map((parish) => (
              <li key={parish.id} className="border-b border-line-soft last:border-b-0">
                <Link href={`/parishes/${parish.id}`} className="flex flex-col gap-0.5 py-2.5">
                  <strong className="text-sm">{parish.name}</strong>
                  <span className="text-xs text-muted">
                    {parish.code} · {parish.city}/{parish.state} · {plural(Number(parish.community_count), 'comunidade', 'comunidades')} ·{' '}
                    {plural(Number(parish.ministry_count), 'pastoral', 'pastorais')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function PendingLink({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <li className="border-b border-line-soft last:border-b-0">
      <Link href={href} className="flex items-center justify-between py-3">
        <span className="flex flex-col gap-0.5">
          <strong className="text-sm">{title}</strong>
          <span className="text-xs text-muted">{detail}</span>
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-muted" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>
    </li>
  );
}
